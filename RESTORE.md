# Restoring a backup

Backups are in `./backups`, named `cyberreserve_YYYYMMDD_HHMMSS.dump` (UTC, PostgreSQL custom
format). One is taken when the stack starts and then every 24 hours; files older than
`BACKUP_RETENTION_DAYS` (default 7) are deleted.

Replace `FILE` below with the dump you want. Run commands from the project folder.
On Windows use **Git Bash** or **cmd** — PowerShell's `<` redirect does not work for binary files.

## A. Test restore into a scratch database (safe — do this regularly)

```
docker compose exec -T postgres psql -U cyberreserve -d postgres -c "CREATE DATABASE restore_test;"
docker compose exec -T postgres pg_restore -U cyberreserve -d restore_test --no-owner < backups/FILE
docker compose exec -T postgres psql -U cyberreserve -d restore_test -c "SELECT count(*) FROM \"Device\";"
docker compose exec -T postgres psql -U cyberreserve -d postgres -c "DROP DATABASE restore_test;"
```

The count must be `12`. `sh scripts/verify.sh` does exactly this automatically.

## B. Real restore (replaces the live database)

```
docker compose stop web
docker compose exec -T postgres pg_restore -U cyberreserve -d cyberreserve --clean --if-exists --no-owner < backups/FILE
docker compose start web
curl http://localhost:3000/api/health
```

`--clean --if-exists` drops the current tables first, so everything after the backup is lost.
Take a fresh backup before you do this:

```
docker compose exec db-backup sh /usr/local/bin/backup.sh --once
```

## C. Restore onto a brand-new server

1. Copy the project folder, your `.env`, and the dump file to the new machine.
2. `docker compose up -d postgres`
3. Run the `pg_restore` line from section B.
4. `docker compose up -d --build`

## Notes

- If you changed `POSTGRES_USER` / `POSTGRES_DB` in `.env`, use those names instead of `cyberreserve`.
- `./backups` is on the same disk as the database. Copy it somewhere else (another machine, a USB
  drive, cloud storage) — a dead disk takes both.
- The dump includes the double-booking lock (`no_overlap_booking`), so a restored database is
  still protected.

## D. Live site (Vercel + Cloudflare D1): the daily GitHub backup

Sections A–C are for the self-hosted Docker/PostgreSQL version. The live site (l3ib.com) uses
Cloudflare D1 (`cyberreserve_l3ib`) since 18 Dec 2026.

The `backup` workflow (`.github/workflows/backup.yml`) exports the D1 database every night at
03:17 Damascus time (`wrangler d1 export`: schema + data as SQL), checks that it loads into a fresh
SQLite database, gzips it, **encrypts** it with `BACKUP_PASSPHRASE`, and stores it in your private
Cloudflare R2 bucket (folder `daily/`, files `d1_cyberreserve_YYYYMMDD_HHMM.sql.gz.enc`).
A second copy stays on GitHub for 7 days.

**Set up once** — GitHub → the repo → Settings → Secrets and variables → Actions:
- `CLOUDFLARE_API_TOKEN` = a Cloudflare API token (My Profile → API Tokens → Create Token →
  Custom token → permission **Account → D1 → Edit**, account: yours).
- `CLOUDFLARE_ACCOUNT_ID` = your Cloudflare account ID (Workers & Pages overview, right side).
- `BACKUP_PASSPHRASE`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`:
  already set for the old Neon backup; they are reused as they are.
- `NEON_DATABASE_URL` is no longer used: delete it.

R2 bucket (already done for the Neon backup): private, lifecycle rule deleting `daily/` after
90 days, an API token with **Object Read & Write** on this bucket only.

Then Actions → **backup** → **Run workflow** once, check it turns green, and that the file appears
in the bucket.

**Get a backup** — Cloudflare → R2 → the bucket → `daily/` → download the file you need.
(Last 7 days only: also Actions → backup → a run → Artifacts → `db-backup-…`, a zip to unzip.)

**Open it** (Git Bash on Windows, or any Linux/Mac terminal). It asks for the passphrase:

```
openssl enc -d -aes-256-cbc -pbkdf2 -iter 300000 -in d1_cyberreserve_YYYYMMDD_HHMM.sql.gz.enc -out backup.sql.gz
gunzip backup.sql.gz
```

That gives `backup.sql`.

**Restore** — two ways:

1. **Cloudflare Time Travel (easiest, last 30 days, no file needed):** puts the whole database back
   to a moment in time.
   ```
   cd cloudflare/d1-worker
   npx wrangler d1 time-travel info cyberreserve_l3ib --timestamp=2026-12-18T03:00:00+03:00
   npx wrangler d1 time-travel restore cyberreserve_l3ib --timestamp=2026-12-18T03:00:00+03:00
   ```
2. **From a backup file:** safest is a NEW D1 database first, check it, then point the Worker at it
   (`database_name` / `database_id` in `cloudflare/d1-worker/wrangler.toml`, then `npx wrangler deploy`):
   ```
   cd cloudflare/d1-worker
   npx wrangler d1 create cyberreserve_restore
   npx wrangler d1 execute cyberreserve_restore --remote --file ../../backup.sql
   ```
   The file creates every table, so it must go into an EMPTY database.

Notes:
- `backup.sql` holds players' names and phone numbers: delete it when you are done.
- GitHub stops scheduled jobs in a repo with no commits for 60 days; a push or one manual run restarts them.
