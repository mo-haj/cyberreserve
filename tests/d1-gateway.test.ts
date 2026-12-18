import assert from 'node:assert/strict';
import test from 'node:test';
import { createD1Booking, getD1BookingContext, D1GatewayError } from '../lib/d1-gateway';

const input = {
  id: 'booking-test',
  userId: 'player-test',
  deviceId: 'device-test',
  groupId: null,
  startTime: new Date('2099-01-01T10:00:00.000Z'),
  endTime: new Date('2099-01-01T11:00:00.000Z'),
  totalPrice: 125,
  locale: 'ar' as const,
  allowActive: 1,
  pcNumber: 1,
};

test('Vercel D1 gateway calls require the explicit enable flag and serialize bookings safely', async () => {
  const keys = ['D1_GATEWAY_BOOKINGS_ENABLED', 'D1_GATEWAY_URL', 'D1_GATEWAY_TOKEN'] as const;
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  try {
    delete process.env.D1_GATEWAY_BOOKINGS_ENABLED;
    delete process.env.D1_GATEWAY_URL;
    delete process.env.D1_GATEWAY_TOKEN;
    assert.equal(await createD1Booking(input, async () => { throw new Error('must not fetch'); }), null);

    process.env.D1_GATEWAY_BOOKINGS_ENABLED = '1';
    process.env.D1_GATEWAY_URL = 'https://gateway.example';
    process.env.D1_GATEWAY_TOKEN = 'x'.repeat(48);
    let sent: { url: string; init?: RequestInit } | undefined;
    const result = await createD1Booking(input, async (url, init) => {
      sent = { url: String(url), init };
      return Response.json({ ok: true, bookingId: input.id });
    });

    assert.deepEqual(result, { ok: true, bookingId: input.id });
    assert.equal(sent?.url, 'https://gateway.example/internal/bookings');
    assert.equal(new Headers(sent?.init?.headers).get('authorization'), `Bearer ${'x'.repeat(48)}`);
    assert.deepEqual(JSON.parse(String(sent?.init?.body)), {
      ...input,
      startTime: input.startTime.toISOString(),
      endTime: input.endTime.toISOString(),
      totalPrice: '125',
    });
  } finally {
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
});

test('Vercel D1 gateway maps booking conflicts and rejects insecure remote URLs', async () => {
  const keys = ['D1_GATEWAY_BOOKINGS_ENABLED', 'D1_GATEWAY_URL', 'D1_GATEWAY_TOKEN'] as const;
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  try {
    process.env.D1_GATEWAY_BOOKINGS_ENABLED = '1';
    process.env.D1_GATEWAY_TOKEN = 'x'.repeat(48);
    process.env.D1_GATEWAY_URL = 'https://gateway.example';
    const result = await createD1Booking(input, async () => Response.json({ error: 'taken' }, { status: 409 }));
    assert.deepEqual(result, { ok: false, error: 'taken' });

    process.env.D1_GATEWAY_URL = 'http://gateway.example';
    await assert.rejects(() => createD1Booking(input), D1GatewayError);
  } finally {
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
});

test('Vercel D1 context client restores dates and numeric values from the Worker response', async () => {
  const keys = ['D1_GATEWAY_BOOKINGS_ENABLED', 'D1_GATEWAY_URL', 'D1_GATEWAY_TOKEN'] as const;
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  try {
    process.env.D1_GATEWAY_BOOKINGS_ENABLED = '1';
    process.env.D1_GATEWAY_URL = 'https://gateway.example';
    process.env.D1_GATEWAY_TOKEN = 'x'.repeat(48);
    let requestUrl = '';
    const context = await getD1BookingContext({
      userId: 'player-test',
      slug: 'arena-test',
      pcNumber: 1,
      startTime: new Date('2099-01-01T10:00:00.000Z'),
      endTime: new Date('2099-01-01T11:00:00.000Z'),
      at: new Date('2026-12-18T12:00:00.000Z'),
    }, async (url) => {
      requestUrl = String(url);
      return Response.json({
        user: { fullName: 'Player Name', nickname: 'player', termsAcceptedAt: '2026-01-01T00:00:00.000Z', homeCity: 'damascus', isBanned: 0, bannedUntil: null, botLocale: 'ar' },
        device: { id: 'device-test', cafeId: 'arena-id', pcNumber: 1, type: 'PC', hourlyRate: null, nightRate: null, isMaintenance: 0, cafe: { id: 'arena-id', hourlyRate: '150', nightShiftRate: '75', subEndsAt: null, subPaused: 0, offers: [{ hours: 2, kind: 'package', price: '200', stationType: '' }] } },
        cancelCount: '2', botLocale: 'ar', ban: null, refused: null,
      });
    });

    assert.equal(requestUrl, 'https://gateway.example/internal/booking-context');
    assert.ok(context?.user?.termsAcceptedAt instanceof Date);
    assert.equal(context?.user?.isBanned, false);
    assert.equal(context?.device?.cafe.hourlyRate, 150);
    assert.equal(context?.device?.cafe.offers[0].price, 200);
    assert.equal(context?.cancelCount, 2);
  } finally {
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
});
