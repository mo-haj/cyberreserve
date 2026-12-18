# D1 schema prototype

This directory is an isolated SQLite schema prototype for the Cloudflare D1 migration.
The production Prisma schema and PostgreSQL migration history remain unchanged.

The schema removes PostgreSQL-only native annotations and uses a separate generated
client output so generating the D1 client cannot overwrite the existing PostgreSQL
client. Because the project is pinned to Prisma 5.22, enum values are represented as
strings and the audit `details` JSON is represented as JSON text. The normalized D1
migration adds trigger checks for enum values and `json_valid(details)`. Application
code still needs to encode/decode `details` at the D1 boundary. The schema's local
file URL is only for Prisma tooling; production access will be configured separately
after the D1 access architecture is finalized.

This prototype does not establish that the current application is D1-compatible.
In particular, booking overlap prevention, PostgreSQL advisory locks, row locking,
and transaction-dependent operations still need D1-specific implementations and
concurrency verification before any production cutover.
