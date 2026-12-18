# CyberReserve D1 gateway (local scaffold)

This Worker is a private Vercel-to-D1 bridge. It currently exposes:

- `GET /internal/health` — authenticated connectivity check.
- `GET /internal/public/cafes?at=<UTC ISO timestamp>` — authenticated snapshot
  for public cafe-list reads. Defaults `at` to the current UTC time. Returns
  `{ at, cafes, devices, activeBookings, offers, games, ratings }`. The arrays
  are normalized rows keyed by `cafeId`/`deviceId`; `activeBookings` contains
  only PENDING or CONFIRMED bookings whose interval contains `at`. Cafe rows
  are published cafes only, devices omit archived records, ratings omit hidden
  reviews, and no user data is returned. The Vercel server must derive the
  existing `CafeSummary` response from this snapshot; this endpoint is not a
  browser-facing public API.
- `POST /internal/booking-context` — authenticated reads for the online booking checks.
- `POST /internal/bookings` — authenticated booking insert with stable-ID retry handling.

It does not expose arbitrary SQL. The Next.js booking writer has a guarded client
integration, but the flag is off by default. Keep the flag unset until all
application reads, writes, audit actions, and post-booking effects use D1.

## Local setup

1. Install the Worker tooling: `npm install` from this directory.
2. Replace the placeholder `database_id` in `wrangler.toml` only after a D1
   database has been created. Do not commit credentials.
3. Apply the local schema: `npx wrangler d1 migrations apply cyberreserve_l3ib --local`.
4. Create `.dev.vars` with `API_TOKEN=<random value at least 32 chars>`.
   This file is local-only and must never be committed.
5. Start the local Worker: `npm run dev`.

The Worker returns generic database errors and relies on the D1 booking triggers
for station overlap and active-booking constraints. Retrying with the same
booking ID and identical fields is safe; reusing the ID with different fields
returns `409 idempotency_conflict`.

## Current boundary

The booking service has guarded D1 reads and writes, and booking-create audit
records are committed atomically with the D1 write. Notifications and other app
routes still use Prisma. Set
`D1_GATEWAY_BOOKINGS_ENABLED=1`, `D1_GATEWAY_URL`, and `D1_GATEWAY_TOKEN` only
after audit, notification, and the rest of the application data paths have been
migrated and tested. Deploying the Worker or applying migrations to a remote D1
database is a later step after local verification and explicit production
cutover approval.
