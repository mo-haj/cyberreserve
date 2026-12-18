#!/usr/bin/env node
// Export a locally restored PostgreSQL backup to D1-compatible INSERT files.
// The dump, exported SQL, and manifest stay under backups/ (gitignored).
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const schemaFile = path.join(root, 'prisma/d1/schema.prisma');
const migrationFile = path.join(root, 'prisma/d1/migrations/0001_init.sql');
const outputDir = path.join(root, 'backups/d1-import');
const container = 'cyberreserve-d1-restore-20261217';
const maxChunkBytes = 120_000;
const maxStatementBytes = 95_000;
const blobChunkBytes = 30_000;
const backupDir = path.join(root, 'backups');
if (!outputDir.startsWith(`${backupDir}${path.sep}`)) throw new Error('D1 import output must stay under the gitignored backups directory');

function docker(...args) {
  return execFileSync('docker', args, {
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
    windowsHide: true,
  }).trim();
}

function migrationOrder(tables) {
  const migration = readFileSync(migrationFile, 'utf8');
  const dependencies = new Map(tables.map((table) => [table, new Set()]));
  const createTable = /CREATE TABLE "([A-Za-z0-9_]+)" \(([\s\S]*?)\n\);/g;
  for (const match of migration.matchAll(createTable)) {
    const [, table, body] = match;
    if (!dependencies.has(table)) continue;
    for (const [, parent] of body.matchAll(/REFERENCES "([A-Za-z0-9_]+)"/g)) {
      if (parent !== table && dependencies.has(parent)) dependencies.get(table).add(parent);
    }
  }

  const ordered = [];
  const remaining = new Set(tables);
  while (remaining.size) {
    const ready = [...remaining].filter((table) => [...dependencies.get(table)].every((parent) => ordered.includes(parent)));
    if (!ready.length) throw new Error(`D1 foreign-key dependency cycle: ${[...remaining].join(', ')}`);
    for (const table of ready) {
      ordered.push(table);
      remaining.delete(table);
    }
  }
  return ordered;
}

function queryRows(table) {
  const columnsText = docker('exec', container, 'psql', '-XAt', '-F', '|', '-U', 'postgres', '-d', 'postgres', '-c',
    `SELECT column_name, data_type FROM information_schema.columns WHERE table_schema='public' AND table_name='${table}' ORDER BY ordinal_position`);
  const columns = columnsText.split(/\r?\n/).filter(Boolean).map((line) => {
    const separator = line.indexOf('|');
    return { name: line.slice(0, separator), type: line.slice(separator + 1) };
  });
  if (!columns.length) throw new Error(`No PostgreSQL table found for ${table}`);

  const quotedColumns = columns.map(({ name }) => `"${name.replaceAll('"', '""')}"`);
  const values = columns.map(({ name, type }) => {
    const col = `"${name.replaceAll('"', '""')}"`;
    if (type === 'boolean') return `CASE WHEN ${col} IS NULL THEN 'NULL' WHEN ${col} THEN '1' ELSE '0' END`;
    // D1 limits each SQL statement to 100 KB. Insert the row with an empty
    // blob, then append bounded hex chunks in separate UPDATE statements.
    if (type === 'bytea') return `CASE WHEN ${col} IS NULL THEN 'NULL' ELSE 'X' || chr(39) || chr(39) END`;
    if (['smallint', 'integer', 'bigint', 'numeric', 'real', 'double precision'].includes(type)) return `COALESCE(${col}::text, 'NULL')`;
    return `quote_nullable(${col}::text)`;
  });
  const prefix = `INSERT OR IGNORE INTO "${table}" (${quotedColumns.join(', ')}) VALUES (`;
  const rowSql = `SELECT encode(convert_to('${prefix.replaceAll("'", "''")}' || ${values.join(" || ',' || ")} || ');', 'UTF8'), 'hex') FROM public."${table}"`;
  const encoded = docker('exec', container, 'psql', '-XAt', '-U', 'postgres', '-d', 'postgres', '-c',
    rowSql);
  const statements = encoded ? encoded.split(/\r?\n/).filter(Boolean).map((line) => Buffer.from(line, 'hex').toString('utf8')) : [];
  const rowCount = statements.length;

  for (const { name, type } of columns.filter((column) => column.type === 'bytea')) {
    const col = `"${name.replaceAll('"', '""')}"`;
    const id = '"id"';
    const maxLength = Number(docker('exec', container, 'psql', '-XAt', '-U', 'postgres', '-d', 'postgres', '-c',
      `SELECT COALESCE(max(octet_length(${col})), 0) FROM public."${table}"`));
    for (let start = 1; start <= maxLength; start += blobChunkBytes) {
      const prefix = `UPDATE "${table}" SET ${col} = CAST(COALESCE(substr(${col}, 1, ${start - 1}), X'') || X'`;
      const suffix = `' || COALESCE(substr(${col}, ${start + blobChunkBytes}), X'') AS BLOB) WHERE ${id} = `;
      const updateQuery = `SELECT encode(convert_to('${prefix.replaceAll("'", "''")}' || encode(substring(${col} FROM ${start} FOR ${blobChunkBytes}), 'hex') || '${suffix.replaceAll("'", "''")}' || quote_nullable(${id}::text) || ';', 'UTF8'), 'hex') FROM public."${table}" WHERE octet_length(${col}) >= ${start}`;
      const encodedUpdates = docker('exec', container, 'psql', '-XAt', '-U', 'postgres', '-d', 'postgres', '-c', updateQuery);
      for (const line of encodedUpdates.split(/\r?\n/).filter(Boolean)) statements.push(Buffer.from(line, 'hex').toString('utf8'));
    }
  }
  return { statements, rowCount };
}

const schema = readFileSync(schemaFile, 'utf8');
const tables = [...schema.matchAll(/^model\s+([A-Za-z0-9_]+)/gm)].map((match) => match[1]);
if (tables.length !== 29) throw new Error(`Expected 29 D1 models, found ${tables.length}`);

rmSync(outputDir, { recursive: true, force: true });
mkdirSync(outputDir, { recursive: true });
const manifest = { source: 'local PostgreSQL restore', tables: [], files: 0, statements: 0 };
let fileIndex = 0;
let chunk = [];
let chunkBytes = 0;

function flush() {
  if (!chunk.length) return;
  fileIndex += 1;
  const name = `${String(fileIndex).padStart(4, '0')}.sql`;
  writeFileSync(path.join(outputDir, name), `${chunk.join('\n')}\n`, { flag: 'wx' });
  manifest.files += 1;
  chunk = [];
  chunkBytes = 0;
}

for (const table of migrationOrder(tables)) {
  const { statements, rowCount } = queryRows(table);
  manifest.tables.push({ name: table, rows: rowCount });
  manifest.statements += statements.length;
  for (const statement of statements) {
    const size = Buffer.byteLength(statement, 'utf8') + 1;
    if (size > maxStatementBytes) throw new Error(`A ${table} statement exceeds D1's 100 KB statement limit`);
    if (chunk.length && chunkBytes + size > maxChunkBytes) flush();
    chunk.push(statement);
    chunkBytes += size;
  }
  flush();
}
writeFileSync(path.join(outputDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, { flag: 'wx' });
console.log(`Prepared ${manifest.tables.reduce((sum, item) => sum + item.rows, 0)} data rows across ${tables.length} tables (${manifest.statements} SQL statements, ${manifest.files} chunks).`);
console.log('Import files and row counts are local-only under backups/d1-import/.');
