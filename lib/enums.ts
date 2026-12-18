// The database is Cloudflare D1 (SQLite), which has no enum types, so Prisma
// stores these as plain strings. These objects keep the old
// `BookingStatus.CONFIRMED` style working; the values must match the CHECK
// triggers in prisma/d1/migrations/0001_init.sql.

export const PowerStatus = { ONLINE: 'ONLINE', OFFLINE: 'OFFLINE', UNKNOWN: 'UNKNOWN' } as const;
export type PowerStatus = (typeof PowerStatus)[keyof typeof PowerStatus];

export const BookingStatus = {
  PENDING: 'PENDING',
  CONFIRMED: 'CONFIRMED',
  COMPLETED: 'COMPLETED',
  CANCELLED: 'CANCELLED',
  NO_SHOW: 'NO_SHOW',
} as const;
export type BookingStatus = (typeof BookingStatus)[keyof typeof BookingStatus];

export const LoginStatus = {
  PENDING: 'PENDING',
  AWAITING_CONTACT: 'AWAITING_CONTACT',
  CONFIRMED: 'CONFIRMED',
  CONSUMED: 'CONSUMED',
  FAILED: 'FAILED',
} as const;
export type LoginStatus = (typeof LoginStatus)[keyof typeof LoginStatus];

export const ActorType = {
  ADMIN: 'ADMIN',
  OWNER: 'OWNER',
  STAFF: 'STAFF',
  PLAYER: 'PLAYER',
  SYSTEM: 'SYSTEM',
  AGENT: 'AGENT',
} as const;
export type ActorType = (typeof ActorType)[keyof typeof ActorType];

export const StationType = { PC: 'PC', PS5: 'PS5', PS4: 'PS4', XBOX: 'XBOX' } as const;
export type StationType = (typeof StationType)[keyof typeof StationType];

export const ArenaRole = { OWNER: 'OWNER', STAFF: 'STAFF' } as const;
export type ArenaRole = (typeof ArenaRole)[keyof typeof ArenaRole];
