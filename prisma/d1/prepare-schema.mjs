// prisma/schema.prisma is GENERATED from prisma/postgres/schema.prisma (the old
// Neon/Postgres schema, kept for rollback). Edit the Postgres file, then run
// `npm run db:d1:schema`. The app talks to Cloudflare D1 through @prisma/adapter-d1.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const sourcePath = fileURLToPath(new URL('../postgres/schema.prisma', import.meta.url));
const outputPath = fileURLToPath(new URL('../schema.prisma', import.meta.url));
let schema = readFileSync(sourcePath, 'utf8');

schema = schema.replace('provider = "postgresql"', 'provider = "sqlite"');
schema = schema.replace('url      = env("DATABASE_URL")', 'url      = "file:./dev.db"');
let insideEnum = false;
schema = schema
  .split(/\r?\n/)
  .filter((line) => {
    if (!insideEnum && /^enum\s+\w+\s*\{$/.test(line)) {
      insideEnum = true;
      return false;
    }
    if (insideEnum) {
      if (/^\}$/.test(line)) insideEnum = false;
      return false;
    }
    return true;
  })
  .join('\n');

for (const enumName of ['PowerStatus', 'BookingStatus', 'LoginStatus', 'ActorType', 'StationType', 'ArenaRole']) {
  schema = schema.replaceAll(enumName, 'String');
}

schema = schema.replace(/^([\t ]+details[\t ]+)Json\?/m, '$1String?');
schema = schema.replace(/\s+@db\.Timestamptz\(3\)/g, '');
schema = schema.replace(/\s+@db\.Decimal\(12, 2\)/g, '');

for (const enumValue of [
  'UNKNOWN', 'PENDING', 'CONFIRMED', 'COMPLETED', 'CANCELLED', 'NO_SHOW',
  'AWAITING_CONTACT', 'CONSUMED', 'FAILED', 'ADMIN', 'OWNER', 'STAFF',
  'PLAYER', 'SYSTEM', 'AGENT', 'PC',
]) {
  schema = schema.replaceAll(`@default(${enumValue})`, `@default("${enumValue}")`);
}

schema = schema.replace(
  'generator client {\n  provider = "prisma-client-js"\n}',
  'generator client {\n  provider        = "prisma-client-js"\n  previewFeatures = ["driverAdapters"]\n}',
);

if (schema.includes('provider = "postgresql"') || schema.includes('@db.') || schema.includes('enum ')) {
  throw new Error('D1 schema conversion left PostgreSQL-only fields or enum declarations behind');
}
let currentSchema = '';
try {
  currentSchema = readFileSync(outputPath, 'utf8');
} catch {
  // The D1 schema has not been generated yet.
}

if (currentSchema !== schema) {
  writeFileSync(outputPath, schema);
  process.stdout.write('Generated prisma/schema.prisma (D1/SQLite) from prisma/postgres/schema.prisma.\n');
} else {
  process.stdout.write('prisma/schema.prisma (D1/SQLite) is current.\n');
}
