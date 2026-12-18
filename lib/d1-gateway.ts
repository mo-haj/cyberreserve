export type D1BookingInput = {
  id: string;
  userId: string;
  deviceId: string;
  groupId: string | null;
  startTime: Date;
  endTime: Date;
  totalPrice: number;
  locale: 'ar' | 'en';
  allowActive: number;
  pcNumber: number;
};

export type D1BookingWriteResult =
  | { ok: true; bookingId: string }
  | { ok: false; error: 'taken' | 'has_active' };

export type D1BookingContext = {
  user: {
    fullName: string | null;
    nickname: string | null;
    termsAcceptedAt: Date | null;
    homeCity: string | null;
    isBanned: boolean;
    bannedUntil: Date | null;
    botLocale: string | null;
  } | null;
  device: {
    id: string;
    cafeId: string;
    pcNumber: number;
    type: string;
    hourlyRate: number | null;
    nightRate: number | null;
    isMaintenance: boolean;
    cafe: {
      id: string;
      hourlyRate: number;
      nightShiftRate: number;
      subEndsAt: Date | null;
      subPaused: boolean;
      offers: { hours: number; kind: string; price: number; stationType: string }[];
    };
  } | null;
  cancelCount: number;
  botLocale: string | null;
  ban: { until: Date | null; reason: string } | null;
  refused: { cancelReason: string | null } | null;
};

type GatewayResponse = { ok?: boolean; bookingId?: string; error?: string };
type ContextResponse = Omit<D1BookingContext, 'user' | 'device' | 'ban'> & {
  user: (Omit<NonNullable<D1BookingContext['user']>, 'termsAcceptedAt' | 'bannedUntil'> & {
    termsAcceptedAt: string | null;
    bannedUntil: string | null;
  }) | null;
  device: (Omit<NonNullable<D1BookingContext['device']>, 'cafe'> & {
    cafe: Omit<NonNullable<D1BookingContext['device']>['cafe'], 'subEndsAt'> & { subEndsAt: string | null };
  }) | null;
  ban: { until: string | null; reason: string } | null;
};

export class D1GatewayError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'D1GatewayError';
  }
}

const asDate = (value: string | null): Date | null => value === null ? null : new Date(value);
const asNumber = (value: unknown, nullable = false): number | null => {
  if (nullable && value === null) return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) throw new D1GatewayError('D1 gateway returned invalid data');
  return parsed;
};

export async function getD1BookingContext(
  input: { userId: string; slug: string; pcNumber: number; startTime: Date; endTime: Date; at: Date },
  fetcher: typeof fetch = fetch,
): Promise<D1BookingContext | null> {
  if (process.env.D1_GATEWAY_BOOKINGS_ENABLED !== '1') return null;
  const base = process.env.D1_GATEWAY_URL?.trim();
  if (!base) throw new D1GatewayError('D1_GATEWAY_URL is required when D1 booking reads are enabled');
  let url: URL;
  try {
    url = new URL(base);
  } catch {
    throw new D1GatewayError('D1_GATEWAY_URL must be an absolute URL');
  }
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  if (url.protocol !== 'https:' && !local) throw new D1GatewayError('D1 gateway requires HTTPS');
  const token = process.env.D1_GATEWAY_TOKEN?.trim();
  if (!token || token.length < 32) throw new D1GatewayError('D1_GATEWAY_TOKEN is missing or too short');

  let response: Response;
  try {
    response = await fetcher(new URL('/internal/booking-context', url), {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        ...input,
        startTime: input.startTime.toISOString(),
        endTime: input.endTime.toISOString(),
        at: input.at.toISOString(),
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(8_000),
    });
  } catch {
    throw new D1GatewayError('D1 gateway request failed');
  }
  if (!response.ok) throw new D1GatewayError('D1 gateway rejected the booking context request');
  let data: ContextResponse;
  try {
    data = await response.json() as ContextResponse;
  } catch {
    throw new D1GatewayError('D1 gateway returned invalid JSON');
  }
  return {
    ...data,
    user: data.user ? {
      ...data.user,
      termsAcceptedAt: asDate(data.user.termsAcceptedAt),
      bannedUntil: asDate(data.user.bannedUntil),
      isBanned: Boolean(data.user.isBanned),
    } : null,
    device: data.device ? {
      ...data.device,
      hourlyRate: asNumber(data.device.hourlyRate, true),
      nightRate: asNumber(data.device.nightRate, true),
      isMaintenance: Boolean(data.device.isMaintenance),
      cafe: {
        ...data.device.cafe,
        hourlyRate: asNumber(data.device.cafe.hourlyRate)!,
        nightShiftRate: asNumber(data.device.cafe.nightShiftRate)!,
        subEndsAt: asDate(data.device.cafe.subEndsAt),
        subPaused: Boolean(data.device.cafe.subPaused),
        offers: data.device.cafe.offers.map((offer) => ({ ...offer, price: asNumber(offer.price)! })),
      },
    } : null,
    ban: data.ban ? { ...data.ban, until: asDate(data.ban.until) } : null,
    cancelCount: asNumber(data.cancelCount)!,
  };
}

function workerUrl(): string | null {
  const configured = process.env.D1_GATEWAY_URL?.trim();
  if (!configured) return null;
  let url: URL;
  try {
    url = new URL(configured);
  } catch {
    throw new D1GatewayError('D1_GATEWAY_URL must be an absolute URL');
  }
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  if (url.protocol !== 'https:' && !local) throw new D1GatewayError('D1 gateway requires HTTPS');
  return new URL('/internal/bookings', url).toString();
}

/** Reads the public arena listing from D1 when explicitly enabled. */
export async function getD1PublicCafes(fetcher: typeof fetch = fetch): Promise<unknown[] | null> {
  if (process.env.D1_GATEWAY_PUBLIC_READS_ENABLED !== '1') return null;
  const base = process.env.D1_GATEWAY_URL?.trim();
  if (!base) throw new D1GatewayError('D1_GATEWAY_URL is required when D1 public reads are enabled');
  let url: URL;
  try {
    url = new URL(base);
  } catch {
    throw new D1GatewayError('D1_GATEWAY_URL must be an absolute URL');
  }
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  if (url.protocol !== 'https:' && !local) throw new D1GatewayError('D1 gateway requires HTTPS');
  let response: Response;
  try {
    response = await fetcher(new URL('/public/arenas', url), {
      method: 'GET',
      headers: { accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(8_000),
    });
  } catch {
    throw new D1GatewayError('D1 gateway request failed');
  }
  if (!response.ok) throw new D1GatewayError('D1 gateway rejected the public arena request');
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new D1GatewayError('D1 gateway returned invalid JSON');
  }
  if (!Array.isArray(data)) throw new D1GatewayError('D1 gateway returned invalid public arena data');
  return data;
}

/**
 * Writes only when explicitly configured. The caller must not enable this
 * until all reads and post-write effects use D1 as well.
 */
export async function createD1Booking(
  input: D1BookingInput,
  fetcher: typeof fetch = fetch,
): Promise<D1BookingWriteResult | null> {
  if (process.env.D1_GATEWAY_BOOKINGS_ENABLED !== '1') return null;
  const endpoint = workerUrl();
  if (!endpoint) throw new D1GatewayError('D1_GATEWAY_URL is required when D1 booking writes are enabled');
  const token = process.env.D1_GATEWAY_TOKEN?.trim();
  if (!token || token.length < 32) throw new D1GatewayError('D1_GATEWAY_TOKEN is missing or too short');
  if (!Number.isSafeInteger(input.totalPrice) || input.totalPrice < 0) {
    throw new D1GatewayError('D1 booking price must be a non-negative whole number');
  }

  let response: Response;
  try {
    response = await fetcher(endpoint, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        ...input,
        startTime: input.startTime.toISOString(),
        endTime: input.endTime.toISOString(),
        totalPrice: String(input.totalPrice),
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(8_000),
    });
  } catch {
    throw new D1GatewayError('D1 gateway request failed');
  }

  let result: GatewayResponse;
  try {
    result = await response.json() as GatewayResponse;
  } catch {
    throw new D1GatewayError('D1 gateway returned invalid JSON');
  }
  if (response.ok && result.ok === true && result.bookingId === input.id) {
    return { ok: true, bookingId: result.bookingId };
  }
  if (response.status === 409 && result.error === 'taken') return { ok: false, error: 'taken' };
  if (response.status === 409 && result.error === 'has_active') return { ok: false, error: 'has_active' };
  throw new D1GatewayError('D1 gateway rejected the booking request');
}
