import assert from 'node:assert/strict';
import test from 'node:test';
import worker, { type D1Database, type D1PreparedStatement, type D1Result, type Env } from '../cloudflare/d1-worker/src/index';

type Stored = Record<string, unknown>;

class MemoryD1 implements D1Database {
  readonly rows = new Map<string, Stored>();
  failWith: string | null = null;

  async batch<T = Record<string, unknown>>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]> {
    if (statements.length === 6) return Array.from({ length: 6 }, () => ({ results: [] as T[] }));
    const write = await statements[0].run<T>();
    const row = await statements[2].first<T>();
    return [write, { meta: { changes: 1 } }, { results: row ? [row] : [] }];
  }

  prepare(query: string): D1PreparedStatement {
    let values: unknown[] = [];
    const self = this;
    return {
      bind(...args: unknown[]) { values = args; return this; },
      async first<T>() {
        if (query.includes('SELECT 1 AS ok')) return { ok: 1 } as T;
        if (query.includes('FROM "Booking"')) return (self.rows.get(String(values[0])) ?? null) as T | null;
        return null;
      },
      async all<T>() { return { results: [] as T[] }; },
      async run<T>(): Promise<D1Result<T>> {
        if (self.failWith) throw new Error(self.failWith);
        const [id, userId, deviceId, groupId, startTime, endTime, totalPrice, confirmedAt, locale, updatedAt] = values;
        if (self.rows.has(String(id))) return { meta: { changes: 0 } };
        const activeCount = [...self.rows.values()].filter((row) => row.userId === values[10]
          && row.status === 'CONFIRMED' && String(row.endTime) > String(values[11])).length;
        if (activeCount >= Number(values[13])) return { meta: { changes: 0 } };
        // SQLite NUMERIC affinity keeps these whole-unit prices as integers.
        self.rows.set(String(id), { id, userId, deviceId, groupId, startTime, endTime, totalPrice: Number(totalPrice), locale, confirmedAt, updatedAt, status: 'CONFIRMED', isWalkIn: false });
        return { meta: { changes: 1 } };
      },
    };
  }
}

function setup() {
  const DB = new MemoryD1();
  const env: Env = { DB, API_TOKEN: 't'.repeat(48) };
  const send = (body: unknown, token = env.API_TOKEN) => worker.fetch(new Request('https://worker.test/internal/bookings', {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }), env);
  return { DB, env, send };
}

const booking = {
  id: 'booking-123', userId: 'player-1', deviceId: 'device-1', groupId: null,
  startTime: '2099-01-01T10:00:00.000Z', endTime: '2099-01-01T11:00:00.000Z',
  totalPrice: '12', locale: 'ar',
  allowActive: 1,
  pcNumber: 1,
};

test('D1 worker rejects unauthenticated booking writes', async () => {
  const { send, DB } = setup();
  const response = await send(booking, 'wrong-token');
  assert.equal(response.status, 401);
  assert.equal(DB.rows.size, 0);
});

test('D1 worker validates payload before writing', async () => {
  const { send, DB } = setup();
  const response = await send({ ...booking, totalPrice: '1e9' });
  assert.equal(response.status, 400);
  assert.equal(DB.rows.size, 0);
});

test('D1 worker rejects fractional booking prices so the amount stays exact', async () => {
  const { send, DB } = setup();
  const response = await send({ ...booking, totalPrice: '12.50' });
  assert.equal(response.status, 400);
  assert.equal(DB.rows.size, 0);
});

test('D1 worker writes a booking and retries the same idempotency key safely', async () => {
  const { send, DB } = setup();
  const first = await send(booking);
  const retry = await send(booking);
  assert.equal(first.status, 200);
  assert.deepEqual(await first.json(), { ok: true, bookingId: booking.id });
  assert.equal(retry.status, 200);
  assert.equal(DB.rows.size, 1);
});

test('D1 worker rejects a reused booking ID with different data', async () => {
  const { send, DB } = setup();
  await send(booking);
  const response = await send({ ...booking, totalPrice: '13' });
  assert.equal(response.status, 409);
  assert.deepEqual(await response.json(), { error: 'idempotency_conflict' });
  assert.equal(DB.rows.size, 1);
});

test('D1 worker enforces the active-booking cap and allows the configured group size', async () => {
  const { send, DB } = setup();
  const first = await send({ ...booking, id: 'group-booking-1', groupId: 'group-1', allowActive: 2 });
  const second = await send({
    ...booking,
    id: 'group-booking-2',
    deviceId: 'device-2',
    groupId: 'group-1',
    startTime: '2099-01-01T12:00:00.000Z',
    endTime: '2099-01-01T13:00:00.000Z',
    allowActive: 2,
  });
  const third = await send({
    ...booking,
    id: 'group-booking-3',
    deviceId: 'device-3',
    groupId: 'group-1',
    startTime: '2099-01-01T14:00:00.000Z',
    endTime: '2099-01-01T15:00:00.000Z',
    allowActive: 2,
  });
  assert.equal(first.status, 200);
  assert.equal(second.status, 200);
  assert.equal(third.status, 409);
  assert.deepEqual(await third.json(), { error: 'has_active' });
  assert.equal(DB.rows.size, 2);
});

test('D1 worker maps trigger conflicts without leaking database errors', async () => {
  const { send, DB } = setup();
  DB.failWith = 'no_overlap_booking: internal sql details';
  const response = await send(booking);
  assert.equal(response.status, 409);
  assert.deepEqual(await response.json(), { error: 'taken' });
});

test('D1 worker hides unexpected database errors', async () => {
  const { send, DB } = setup();
  DB.failWith = 'secret database internals';
  const response = await send(booking);
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: 'database_unavailable' });
});

test('D1 health endpoint requires auth and checks the binding', async () => {
  const { env } = setup();
  const denied = await worker.fetch(new Request('https://worker.test/internal/health'), env);
  assert.equal(denied.status, 401);
  const allowed = await worker.fetch(new Request('https://worker.test/internal/health', {
    headers: { authorization: `Bearer ${env.API_TOKEN}` },
  }), env);
  assert.equal(allowed.status, 200);
  assert.deepEqual(await allowed.json(), { ok: true });
});

test('D1 booking-context endpoint requires auth and rejects incomplete requests', async () => {
  const { env } = setup();
  const denied = await worker.fetch(new Request('https://worker.test/internal/booking-context', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{}',
  }), env);
  assert.equal(denied.status, 401);
  const invalid = await worker.fetch(new Request('https://worker.test/internal/booking-context', {
    method: 'POST',
    headers: { authorization: `Bearer ${env.API_TOKEN}`, 'content-type': 'application/json' },
    body: '{}',
  }), env);
  assert.equal(invalid.status, 400);
});
