export interface D1Result<T = Record<string, unknown>> {
  results?: T[] | null;
  meta?: { changes?: number };
}

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  run<T = Record<string, unknown>>(): Promise<D1Result<T>>;
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch<T = Record<string, unknown>>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]>;
}

export interface Env {
  DB: D1Database;
  API_TOKEN: string;
}

type BookingPayload = {
  id: string;
  userId: string;
  deviceId: string;
  groupId: string | null;
  startTime: string;
  endTime: string;
  totalPrice: string;
  locale: 'ar' | 'en';
  allowActive: number;
  pcNumber: number;
};

const MAX_BODY_BYTES = 8 * 1024;
const PUBLIC_CAFES_SQL = [
  `SELECT "id", "slug", "nameEn", "nameAr", "city", "areaEn", "areaAr", "taglineEn", "taglineAr",
     "hourlyRate", "currency", "coverImage", "logoImage", "isDemo", "latitude", "longitude",
     "openMin", "closeMin", "createdAt"
   FROM "Cafe" WHERE "isPublished" = 1
   ORDER BY "isDemo" ASC, "createdAt" ASC, "slug" ASC`,
  `SELECT d."id", d."cafeId", d."pcNumber", d."type", d."label", d."hourlyRate", d."nightRate",
     d."isMaintenance", d."specs", d."groupId", g."type" AS "groupType", g."gpu" AS "groupGpu",
     g."ram" AS "groupRam", g."screen" AS "groupScreen", g."refreshHz" AS "groupRefreshHz"
   FROM "Device" d LEFT JOIN "StationGroup" g ON g."id" = d."groupId"
   JOIN "Cafe" c ON c."id" = d."cafeId"
   WHERE d."archivedAt" IS NULL AND c."isPublished" = 1
   ORDER BY d."cafeId", d."pcNumber"`,
  `SELECT b."deviceId", b."startTime", b."endTime", b."status"
   FROM "Booking" b JOIN "Device" d ON d."id" = b."deviceId"
   JOIN "Cafe" c ON c."id" = d."cafeId"
   WHERE b."status" IN ('PENDING', 'CONFIRMED') AND b."startTime" <= ? AND b."endTime" > ?
     AND d."archivedAt" IS NULL AND c."isPublished" = 1`,
  `SELECT o."cafeId", o."hours", o."kind", o."price", o."stationType", o."noteAr", o."noteEn"
   FROM "ArenaOffer" o JOIN "Cafe" c ON c."id" = o."cafeId"
   WHERE c."isPublished" = 1 ORDER BY o."cafeId", o."hours", o."createdAt"`,
  `SELECT cg."cafeId", g."slug", g."name", g."genreEn", g."genreAr", g."imageUrl"
   FROM "CafeGame" cg JOIN "Game" g ON g."id" = cg."gameId"
   JOIN "Cafe" c ON c."id" = cg."cafeId"
   WHERE c."isPublished" = 1 ORDER BY cg."cafeId", g."name"`,
  `SELECT "cafeId", AVG("stars") AS "avg", COUNT(*) AS "count"
   FROM "ArenaReview" WHERE "hidden" = 0 GROUP BY "cafeId"`,
];
const BOOKING_INSERT = `
  INSERT INTO "Booking" (
    "id", "userId", "deviceId", "groupId", "startTime", "endTime",
    "totalPrice", "status", "confirmedAt", "locale", "updatedAt"
  ) SELECT ?, ?, ?, ?, ?, ?, ?, 'CONFIRMED', ?, ?, ?
    WHERE (SELECT COUNT(*) FROM "Booking" AS active
      WHERE active."userId" = ? AND active."isWalkIn" = 0
        AND active."status" IN ('PENDING', 'CONFIRMED')
        AND active."endTime" > ? AND active."id" <> ?) < ?
  ON CONFLICT("id") DO NOTHING
`;
const BOOKING_BY_ID = `
  SELECT "id", "userId", "deviceId", "groupId", "startTime", "endTime", "totalPrice", "locale"
  FROM "Booking" WHERE "id" = ?
`;
const BOOKING_AUDIT_INSERT = `
  INSERT INTO "AuditLog" ("id", "actorType", "userId", "action", "details", "cafeId")
  SELECT ?, 'PLAYER', ?, 'booking.create', ?, d."cafeId"
  FROM "Device" d WHERE d."id" = ? AND EXISTS (SELECT 1 FROM "Booking" WHERE "id" = ?)
  ON CONFLICT("id") DO NOTHING
`;
const BOOKING_CONTEXT_SQL = [
  `SELECT "fullName", "nickname", "termsAcceptedAt", "homeCity", "isBanned", "bannedUntil", "botLocale" FROM "User" WHERE "id" = ?`,
  `SELECT d."id", d."cafeId", d."pcNumber", d."type", d."hourlyRate", d."nightRate", d."isMaintenance",
     c."hourlyRate" AS "arenaHourlyRate", c."nightShiftRate" AS "arenaNightRate", c."subEndsAt", c."subPaused"
   FROM "Device" d JOIN "Cafe" c ON c."id" = d."cafeId"
   WHERE d."pcNumber" = ? AND d."archivedAt" IS NULL AND c."slug" = ? AND c."isPublished" = 1 LIMIT 1`,
  `SELECT COUNT(*) AS "count" FROM "Booking" WHERE "userId" = ? AND "cancelledBy" = 'PLAYER' AND "cancelledAt" > ?`,
  `SELECT "until", "reason" FROM "ArenaBan" WHERE "userId" = ? AND "cafeId" = (SELECT "id" FROM "Cafe" WHERE "slug" = ?) LIMIT 1`,
  `SELECT b."cancelReason" FROM "Booking" b JOIN "Device" d ON d."id" = b."deviceId"
   WHERE b."userId" = ? AND b."cancelledBy" = 'ARENA' AND b."status" = 'CANCELLED'
     AND d."cafeId" = (SELECT "id" FROM "Cafe" WHERE "slug" = ?)
     AND b."startTime" < ? AND b."endTime" > ?
   ORDER BY b."cancelledAt" DESC LIMIT 1`,
  `SELECT "hours", "kind", "price", "stationType" FROM "ArenaOffer"
   WHERE "cafeId" = (SELECT "id" FROM "Cafe" WHERE "slug" = ?)`
];

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
}

function constantTimeEqual(a: string, b: string): boolean {
  const encoder = new TextEncoder();
  const left = encoder.encode(a);
  const right = encoder.encode(b);
  let mismatch = left.length ^ right.length;
  const max = Math.max(left.length, right.length);
  for (let i = 0; i < max; i += 1) mismatch |= (left[i] ?? 0) ^ (right[i] ?? 0);
  return mismatch === 0;
}

function validId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 128 && /^[\w-]+$/.test(value);
}

function validDate(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 40 || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value)) return false;
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString() === value;
}

function parseBooking(value: unknown): BookingPayload | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  if (!validId(input.id) || !validId(input.userId) || !validId(input.deviceId)) return null;
  if (input.groupId !== null && !validId(input.groupId)) return null;
  if (!validDate(input.startTime) || !validDate(input.endTime) || input.endTime <= input.startTime) return null;
  // Booking pricing rounds to whole currency units. D1 NUMERIC affinity stores
  // integer prices exactly, avoiding binary float conversion for this write.
  if (typeof input.totalPrice !== 'string' || !/^(?:0|[1-9]\d{0,9})$/.test(input.totalPrice)) return null;
  if (!Number.isInteger(input.allowActive) || (input.allowActive as number) < 1 || (input.allowActive as number) > 20) return null;
  if (!Number.isInteger(input.pcNumber) || (input.pcNumber as number) < 1) return null;
  if (input.locale !== 'ar' && input.locale !== 'en') return null;
  return {
    id: input.id,
    userId: input.userId,
    deviceId: input.deviceId,
    groupId: input.groupId as string | null,
    startTime: input.startTime,
    endTime: input.endTime,
    totalPrice: input.totalPrice,
    locale: input.locale,
    allowActive: input.allowActive as number,
    pcNumber: input.pcNumber as number,
  };
}

function sameBooking(row: Record<string, unknown>, booking: BookingPayload): boolean {
  return row.id === booking.id
    && row.userId === booking.userId
    && row.deviceId === booking.deviceId
    && (row.groupId ?? null) === booking.groupId
    && row.startTime === booking.startTime
    && row.endTime === booking.endTime
    && String(row.totalPrice) === booking.totalPrice
    && row.locale === booking.locale;
}

function authorized(request: Request, env: Env): boolean {
  if (!env.API_TOKEN || env.API_TOKEN.length < 32) return false;
  const supplied = (request.headers.get('authorization') ?? '').match(/^Bearer ([^\s]+)$/)?.[1] ?? '';
  return constantTimeEqual(supplied, env.API_TOKEN);
}

async function bookingContext(request: Request, env: Env): Promise<Response> {
  if (!env.API_TOKEN || env.API_TOKEN.length < 32) return json({ error: 'service_unavailable' }, 503);
  if (!authorized(request, env)) return json({ error: 'unauthorized' }, 401);
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) return json({ error: 'unsupported_media_type' }, 415);
  const length = Number(request.headers.get('content-length') ?? 0);
  if (length > MAX_BODY_BYTES) return json({ error: 'payload_too_large' }, 413);
  let input: Record<string, unknown>;
  try {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) return json({ error: 'payload_too_large' }, 413);
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return json({ error: 'invalid_context' }, 400);
    input = parsed as Record<string, unknown>;
  } catch {
    return json({ error: 'invalid_json' }, 400);
  }
  if (!validId(input.userId) || typeof input.slug !== 'string' || !/^[\w-]{1,100}$/.test(input.slug)
    || !Number.isInteger(input.pcNumber) || (input.pcNumber as number) < 1
    || !validDate(input.startTime) || !validDate(input.endTime) || input.endTime <= input.startTime
    || !validDate(input.at)) return json({ error: 'invalid_context' }, 400);

  const start = input.startTime;
  const end = input.endTime;
  const at = input.at;
  const cutoff = new Date(new Date(at).getTime() - 24 * 60 * 60_000).toISOString();
  try {
    const results = await env.DB.batch<Record<string, unknown>>([
      env.DB.prepare(BOOKING_CONTEXT_SQL[0]).bind(input.userId),
      env.DB.prepare(BOOKING_CONTEXT_SQL[1]).bind(input.pcNumber, input.slug),
      env.DB.prepare(BOOKING_CONTEXT_SQL[2]).bind(input.userId, cutoff),
      env.DB.prepare(BOOKING_CONTEXT_SQL[3]).bind(input.userId, input.slug),
      env.DB.prepare(BOOKING_CONTEXT_SQL[4]).bind(input.userId, input.slug, end, start),
      env.DB.prepare(BOOKING_CONTEXT_SQL[5]).bind(input.slug),
    ]);
    const user = results[0]?.results?.[0] ?? null;
    const row = results[1]?.results?.[0] ?? null;
    const cancels = Number(results[2]?.results?.[0]?.count ?? 0);
    const rawBan = results[3]?.results?.[0] ?? null;
    const ban = rawBan && (!rawBan.until || new Date(String(rawBan.until)).getTime() > new Date(at).getTime()) ? rawBan : null;
    const refused = results[4]?.results?.[0] ?? null;
    const offers = results[5]?.results ?? [];
    const device = row ? {
      id: row.id,
      cafeId: row.cafeId,
      pcNumber: row.pcNumber,
      type: row.type,
      hourlyRate: row.hourlyRate,
      nightRate: row.nightRate,
      isMaintenance: Boolean(row.isMaintenance),
      cafe: {
        id: row.cafeId,
        hourlyRate: row.arenaHourlyRate,
        nightShiftRate: row.arenaNightRate,
        subEndsAt: row.subEndsAt,
        subPaused: Boolean(row.subPaused),
        offers,
      },
    } : null;
    return json({ user, device, cancelCount: cancels, botLocale: user?.botLocale ?? null, ban, refused });
  } catch {
    return json({ error: 'database_unavailable' }, 503);
  }
}

async function publicCafes(request: Request, env: Env): Promise<Response> {
  if (!env.API_TOKEN || env.API_TOKEN.length < 32) return json({ error: 'service_unavailable' }, 503);
  if (!authorized(request, env)) return json({ error: 'unauthorized' }, 401);
  const at = new URL(request.url).searchParams.get('at') ?? new Date().toISOString();
  if (!validDate(at)) return json({ error: 'invalid_at' }, 400);
  try {
    const results = await env.DB.batch<Record<string, unknown>>([
      env.DB.prepare(PUBLIC_CAFES_SQL[0]),
      env.DB.prepare(PUBLIC_CAFES_SQL[1]),
      env.DB.prepare(PUBLIC_CAFES_SQL[2]).bind(at, at),
      env.DB.prepare(PUBLIC_CAFES_SQL[3]),
      env.DB.prepare(PUBLIC_CAFES_SQL[4]),
      env.DB.prepare(PUBLIC_CAFES_SQL[5]),
    ]);
    return json({
      at,
      cafes: results[0]?.results ?? [],
      devices: results[1]?.results ?? [],
      activeBookings: results[2]?.results ?? [],
      offers: results[3]?.results ?? [],
      games: results[4]?.results ?? [],
      ratings: results[5]?.results ?? [],
    });
  } catch {
    return json({ error: 'database_unavailable' }, 503);
  }
}

async function createBooking(request: Request, env: Env): Promise<Response> {
  if (!env.API_TOKEN || env.API_TOKEN.length < 32) return json({ error: 'service_unavailable' }, 503);
  const authorization = request.headers.get('authorization') ?? '';
  const supplied = authorization.match(/^Bearer ([^\s]+)$/)?.[1] ?? '';
  if (!constantTimeEqual(supplied, env.API_TOKEN)) return json({ error: 'unauthorized' }, 401);
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) return json({ error: 'unsupported_media_type' }, 415);
  const length = Number(request.headers.get('content-length') ?? 0);
  if (length > MAX_BODY_BYTES) return json({ error: 'payload_too_large' }, 413);

  let raw: string;
  try {
    raw = await request.text();
  } catch {
    return json({ error: 'invalid_json' }, 400);
  }
  if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) return json({ error: 'payload_too_large' }, 413);

  let input: unknown;
  try {
    input = JSON.parse(raw);
  } catch {
    return json({ error: 'invalid_json' }, 400);
  }
  const booking = parseBooking(input);
  if (!booking) return json({ error: 'invalid_booking' }, 400);

  const now = new Date().toISOString();
  try {
    const [writeResult, , readResult] = await env.DB.batch<Record<string, unknown>>([
      env.DB.prepare(BOOKING_INSERT).bind(
        booking.id,
        booking.userId,
        booking.deviceId,
        booking.groupId,
        booking.startTime,
        booking.endTime,
        booking.totalPrice,
        now,
        booking.locale,
        now,
        booking.userId,
        now,
        booking.id,
        booking.allowActive,
      ),
      env.DB.prepare(BOOKING_AUDIT_INSERT).bind(
        `booking_create_${booking.id}`,
        booking.userId,
        JSON.stringify({ bookingId: booking.id, pcNumber: booking.pcNumber }),
        booking.deviceId,
        booking.id,
      ),
      env.DB.prepare(BOOKING_BY_ID).bind(booking.id),
    ]);
    const stored = readResult?.results?.[0] ?? null;
    if (!stored && writeResult?.meta?.changes === 0) return json({ error: 'has_active' }, 409);
    if (!stored) return json({ error: 'booking_write_failed' }, 503);
    if (!sameBooking(stored, booking)) return json({ error: 'idempotency_conflict' }, 409);
    return json({ ok: true, bookingId: booking.id });
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (message.includes('no_overlap_booking')) return json({ error: 'taken' }, 409);
    if (message.includes('active_booking_exists')) return json({ error: 'has_active' }, 409);
    // Do not return or log driver details, SQL, payloads, or credentials.
    return json({ error: 'database_unavailable' }, 503);
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/internal/health' && request.method === 'GET') {
      if (!env.API_TOKEN || env.API_TOKEN.length < 32) return json({ error: 'service_unavailable' }, 503);
      if (!authorized(request, env)) return json({ error: 'unauthorized' }, 401);
      try {
        await env.DB.prepare('SELECT 1 AS ok').first();
        return json({ ok: true });
      } catch {
        return json({ error: 'database_unavailable' }, 503);
      }
    }
    if (url.pathname === '/internal/booking-context' && request.method === 'POST') return bookingContext(request, env);
    if (url.pathname === '/internal/public/cafes' && request.method === 'GET') return publicCafes(request, env);
    if (url.pathname === '/internal/bookings' && request.method === 'POST') return createBooking(request, env);
    return json({ error: 'not_found' }, 404);
  },
};

export const __test__ = { authorized, constantTimeEqual, parseBooking, sameBooking, publicCafes };
