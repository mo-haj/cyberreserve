# CyberReserve D1 gateway

The website runs on Vercel, which cannot bind a Cloudflare D1 database directly.
This Worker holds the D1 binding (`DB` → `cyberreserve_l3ib`) and runs one
parameterised SQL statement per request for the website's Prisma client
(`@prisma/adapter-d1` + `lib/d1-remote.ts`).

Endpoints (both need `Authorization: Bearer <API_TOKEN>`):

- `GET /internal/health` — connectivity check.
- `POST /internal/d1/query` — body `{ sql, params, mode: "raw" | "run" }`.
  `raw` returns `{ columns, rows }`, `run` returns `{ changes }`. Blobs travel as
  `{ "$bytes": "<base64>" }`. SQL errors (constraint and trigger names such as
  `no_overlap_booking`) come back as `400 { error: "d1_error", message }`;
  anything else is a generic `503`.

Because the token allows any SQL on the database, treat it like a database
password: only in the Worker secret `API_TOKEN` and the Vercel variable
`D1_GATEWAY_TOKEN`. The Worker refuses to run if the token is shorter than 32
characters.

## Deploy

```powershell
cd cloudflare/d1-worker
npm install
npx wrangler login
npx wrangler secret put API_TOKEN     # paste a random 48+ character value
npx wrangler deploy
```

Then set `D1_GATEWAY_URL` (the `*.workers.dev` address) and `D1_GATEWAY_TOKEN`
(the same value) in Vercel.

## Local

1. Create `.dev.vars` with `API_TOKEN=<random value at least 32 chars>` (never commit it).
2. `npx wrangler d1 execute cyberreserve_l3ib --local --file ../../prisma/d1/migrations/0001_init.sql`
3. `npm run dev`, then run the site with `D1_GATEWAY_URL=http://127.0.0.1:8787`.

## Schema changes

Edit `prisma/postgres/schema.prisma`, run `npm run db:d1:schema` (regenerates
`prisma/schema.prisma`), and write the matching SQL as a new file in
`prisma/d1/migrations/`, applied with `wrangler d1 execute ... --remote --file`.
