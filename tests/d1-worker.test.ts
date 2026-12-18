// The whole D1 data path, end to end, without the network:
// PrismaClient -> @prisma/adapter-d1 -> lib/d1-remote (HTTP shim) -> gateway Worker -> SQLite.
// node:sqlite stands in for D1, with the real 0001_init.sql schema and triggers.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { PrismaClient } from '@prisma/client';
import { PrismaD1 } from '@prisma/adapter-d1';
import worker, { type D1Database, type D1PreparedStatement, type Env } from '../cloudflare/d1-worker/src/index';
import { createRemoteD1, decodeCell, encodeParam, gatewayEndpoint } from '../lib/d1-remote';

const TOKEN = 'test-token-0123456789-0123456789-abcdef';
const ORIGIN = 'https://gateway.test';

/** A D1 binding backed by an in-memory SQLite database, raising errors the way D1 words them. */
function sqliteD1(db: DatabaseSync): D1Database {
  const wrap = <T>(fn: () => T): T => {
    try {
      return fn();
    } catch (err) {
      throw new Error(`D1_ERROR: ${err instanceof Error ? err.message : String(err)}: SQLITE_CONSTRAINT`);
    }
  };
  return {
    prepare(sql: string): D1PreparedStatement {
      let values: unknown[] = [];
      const stmt: D1PreparedStatement = {
        bind(...args: unknown[]) {
          values = args;
          return stmt;
        },
        async first<T>() {
          return wrap(() => (db.prepare(sql).get(...(values as never[])) ?? null) as T | null);
        },
        async run() {
          return wrap(() => ({ meta: { changes: Number(db.prepare(sql).run(...(values as never[])).changes) } }));
        },
        async raw<T>() {
          return wrap(() => {
            const s = db.prepare(sql);
            const rows = s.all(...(values as never[])) as Record<string, unknown>[];
            const cols = s.columns().map((c) => c.name);
            return [cols, ...rows.map((r) => cols.map((c) => r[c]))] as unknown as [string[], ...T[]];
          });
        },
      };
      return stmt;
    },
  };
}

function setup() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync('prisma/d1/migrations/0001_init.sql', 'utf8'));
  const env: Env = { DB: sqliteD1(db), API_TOKEN: TOKEN };
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => worker.fetch(new Request(input, init), env)) as typeof fetch;
  const prisma = new PrismaClient({ adapter: new PrismaD1(createRemoteD1({ url: ORIGIN, token: TOKEN, fetchImpl }) as never) });
  return { db, env, prisma };
}

async function seedArena(prisma: PrismaClient) {
  const cafe = await prisma.cafe.create({
    data: {
      slug: 'test', nameEn: 'T', nameAr: 'T', areaEn: 'a', areaAr: 'a', addressEn: 'a', addressAr: 'a',
      taglineEn: '', taglineAr: '', hoursEn: '', hoursAr: '', hourlyRate: '100', nightShiftRate: '80', coverImage: '',
    },
  });
  const device = await prisma.device.create({ data: { cafeId: cafe.id, pcNumber: 1 } });
  const [a, b] = await Promise.all([prisma.user.create({ data: { name: 'a' } }), prisma.user.create({ data: { name: 'b' } })]);
  return { cafe, device, a, b };
}

test('worker refuses requests without the right token', async () => {
  const { env } = setup();
  const body = JSON.stringify({ sql: 'SELECT 1', params: [], mode: 'raw' });
  const none = await worker.fetch(new Request(`${ORIGIN}/internal/d1/query`, { method: 'POST', headers: { 'content-type': 'application/json' }, body }), env);
  assert.equal(none.status, 401);
  const wrong = await worker.fetch(new Request(`${ORIGIN}/internal/d1/query`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${TOKEN}x` }, body }), env);
  assert.equal(wrong.status, 401);
  const weak = await worker.fetch(new Request(`${ORIGIN}/internal/d1/query`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer short' }, body }), { ...env, API_TOKEN: 'short' });
  assert.equal(weak.status, 503);
});

test('worker rejects malformed queries and hides non-SQL errors', async () => {
  const { env } = setup();
  const post = (body: unknown) => worker.fetch(new Request(`${ORIGIN}/internal/d1/query`, {
    method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${TOKEN}` }, body: JSON.stringify(body),
  }), env);
  assert.equal((await post({ sql: 'SELECT 1', params: [{ evil: 1 }], mode: 'raw' })).status, 400);
  assert.equal((await post({ sql: 'SELECT 1', params: [], mode: 'exec' })).status, 400);
  assert.equal((await post({ sql: '', params: [], mode: 'raw' })).status, 400);
  const res = await worker.fetch(new Request(`${ORIGIN}/internal/d1/query`, {
    method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${TOKEN}` }, body: JSON.stringify({ sql: 'SELECT 1', params: [], mode: 'raw' }),
  }), { ...env, DB: { prepare() { throw new Error('secret internal detail'); } } });
  assert.equal(res.status, 503);
  assert.doesNotMatch(await res.text(), /secret/);
});

test('gateway URL must be https (or this computer)', () => {
  assert.throws(() => gatewayEndpoint('http://example.com'));
  assert.equal(gatewayEndpoint('https://x.workers.dev/'), 'https://x.workers.dev/internal/d1/query');
  assert.equal(gatewayEndpoint('http://127.0.0.1:8787'), 'http://127.0.0.1:8787/internal/d1/query');
  assert.throws(() => createRemoteD1({ url: 'https://x.workers.dev', token: 'short' }));
});

test('bytes survive the trip both ways', () => {
  const encoded = encodeParam([1, 2, 255]);
  assert.deepEqual(encoded, { $bytes: Buffer.from([1, 2, 255]).toString('base64') });
  assert.deepEqual(decodeCell(encoded), [1, 2, 255]);
});

test('prisma reads and writes through the worker, dates in Prisma format', async () => {
  const { db, prisma } = setup();
  const { device, a } = await seedArena(prisma);
  const start = new Date('2030-01-01T10:00:00.000Z');
  const booking = await prisma.booking.create({
    data: { userId: a.id, deviceId: device.id, startTime: start, endTime: new Date('2030-01-01T12:00:00.500Z'), totalPrice: '200', status: 'CONFIRMED' },
  });
  const raw = db.prepare('SELECT startTime, endTime FROM Booking WHERE id = ?').get(booking.id) as Record<string, string>;
  assert.equal(raw.startTime, '2030-01-01T10:00:00+00:00');
  assert.equal(raw.endTime, '2030-01-01T12:00:00.500+00:00');
  const found = await prisma.booking.findMany({ where: { startTime: { lt: new Date('2030-01-01T10:00:00.001Z') } } });
  assert.equal(found.length, 1);
  assert.equal(found[0].startTime.toISOString(), start.toISOString());
  assert.equal(String(found[0].totalPrice), '200');
});

test('booking triggers: overlap and second active booking are refused', async () => {
  const { prisma } = setup();
  const { device, a, b } = await seedArena(prisma);
  const day = (h: number) => new Date(Date.UTC(2030, 0, 1, h));
  await prisma.booking.create({ data: { userId: a.id, deviceId: device.id, startTime: day(10), endTime: day(12), totalPrice: '1', status: 'CONFIRMED' } });
  await assert.rejects(
    prisma.booking.create({ data: { userId: b.id, deviceId: device.id, startTime: day(11), endTime: day(13), totalPrice: '1', status: 'CONFIRMED' } }),
    /no_overlap_booking/,
  );
  const other = await prisma.device.create({ data: { cafeId: device.cafeId, pcNumber: 2 } });
  await assert.rejects(
    prisma.booking.create({ data: { userId: a.id, deviceId: other.id, startTime: day(14), endTime: day(15), totalPrice: '1', status: 'CONFIRMED' } }),
    /active_booking_exists/,
  );
  // Back to back is fine.
  await prisma.booking.create({ data: { userId: b.id, deviceId: device.id, startTime: day(12), endTime: day(13), totalPrice: '1', status: 'CONFIRMED' } });
});

test('unique violations map to P2002', async () => {
  const { prisma } = setup();
  await prisma.user.create({ data: { name: 'x', phone: '+963900000000' } });
  await assert.rejects(prisma.user.create({ data: { name: 'y', phone: '+963900000000' } }), (err: { code?: string }) => err.code === 'P2002');
});

test('images (bytes) round-trip', async () => {
  const { prisma } = setup();
  const { cafe } = await seedArena(prisma);
  const data = Buffer.from(Array.from({ length: 70_000 }, (_, i) => i % 256));
  const img = await prisma.arenaImage.create({ data: { cafeId: cafe.id, kind: 'logo', mime: 'image/png', data } });
  const back = await prisma.arenaImage.findUnique({ where: { id: img.id } });
  assert.ok(back && Buffer.from(back.data).equals(data));
});

test('the datetime fix turns imported PostgreSQL text into Prisma format', async () => {
  const { db, prisma } = setup();
  const { device, a } = await seedArena(prisma);
  db.exec(`INSERT INTO "Booking" ("id","userId","deviceId","startTime","endTime","totalPrice","status","createdAt","updatedAt")
    VALUES ('old1','${a.id}','${device.id}','2026-11-25 17:00:00+00','2026-11-25 22:00:00.86+00',700.00,'COMPLETED','2026-11-25 16:00:31.862+00','2026-11-25 17:00:00')`);
  await assert.rejects(prisma.booking.findUnique({ where: { id: 'old1' } }));
  db.exec(readFileSync('prisma/d1/fix-datetimes.sql', 'utf8'));
  db.exec(readFileSync('prisma/d1/fix-datetimes.sql', 'utf8')); // runs twice safely
  const row = db.prepare('SELECT startTime, endTime, createdAt, updatedAt FROM Booking WHERE id = ?').get('old1') as Record<string, string>;
  assert.deepEqual({ ...row }, {
    startTime: '2026-11-25T17:00:00+00:00',
    endTime: '2026-11-25T22:00:00.860+00:00',
    createdAt: '2026-11-25T16:00:31.862+00:00',
    updatedAt: '2026-11-25T17:00:00+00:00',
  });
  const b = await prisma.booking.findUnique({ where: { id: 'old1' } });
  assert.equal(b?.endTime.toISOString(), '2026-11-25T22:00:00.860Z');
  const check = db.prepare(readFileSync('prisma/d1/check-datetimes.sql', 'utf8')).get() as { bad_timestamps: number };
  assert.equal(check.bad_timestamps, 0);
  // The update trigger is back.
  assert.ok(db.prepare(`SELECT 1 FROM sqlite_master WHERE type='trigger' AND name='Booking_guard_update'`).get());
});
