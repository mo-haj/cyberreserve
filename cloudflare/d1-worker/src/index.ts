// CyberReserve D1 gateway.
//
// The website runs on Vercel, where a Cloudflare D1 binding is not available.
// This Worker owns the D1 binding and runs one parameterised SQL statement per
// request for the website's Prisma client (lib/d1-remote.ts). Only a caller that
// holds API_TOKEN (a Worker secret, also set in Vercel) can use it.

export interface D1Meta {
  changes?: number;
}

export interface D1Result<T = Record<string, unknown>> {
  results?: T[] | null;
  meta?: D1Meta;
}

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  raw<T = unknown[]>(options: { columnNames: true }): Promise<[string[], ...T[]]>;
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement;
}

export interface Env {
  DB: D1Database;
  API_TOKEN: string;
}

/** A blob travels as base64 in JSON, in both directions. */
type EncodedBytes = { $bytes: string };
type Param = string | number | boolean | null | EncodedBytes;
type Query = { sql: string; params: Param[]; mode: 'raw' | 'run' };

const MIN_TOKEN_LENGTH = 32;
// Images are at most 1.5 MB; base64 makes them a third bigger.
const MAX_BODY_BYTES = 3 * 1024 * 1024;
const MAX_SQL_LENGTH = 100_000; // D1's own statement limit
const MAX_PARAMS = 100; // D1 allows 100 bound values per statement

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

function tokenConfigured(env: Env): boolean {
  return typeof env.API_TOKEN === 'string' && env.API_TOKEN.length >= MIN_TOKEN_LENGTH;
}

function authorized(request: Request, env: Env): boolean {
  if (!tokenConfigured(env)) return false;
  const supplied = (request.headers.get('authorization') ?? '').match(/^Bearer ([^\s]+)$/)?.[1] ?? '';
  return constantTimeEqual(supplied, env.API_TOKEN);
}

function isEncodedBytes(value: unknown): value is EncodedBytes {
  return !!value && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).length === 1 && typeof (value as EncodedBytes).$bytes === 'string';
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

function fromBase64(text: string): Uint8Array {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function parseQuery(value: unknown): Query | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  if (typeof input.sql !== 'string' || input.sql.length === 0 || input.sql.length > MAX_SQL_LENGTH) return null;
  if (input.mode !== 'raw' && input.mode !== 'run') return null;
  const params = input.params ?? [];
  if (!Array.isArray(params) || params.length > MAX_PARAMS) return null;
  for (const p of params) {
    const ok = p === null || typeof p === 'string' || typeof p === 'boolean'
      || (typeof p === 'number' && Number.isFinite(p)) || isEncodedBytes(p);
    if (!ok) return null;
  }
  return { sql: input.sql, params: params as Param[], mode: input.mode };
}

function bindValue(p: Param): unknown {
  if (isEncodedBytes(p)) return fromBase64(p.$bytes);
  if (p === true) return 1;
  if (p === false) return 0;
  return p;
}

function encodeCell(cell: unknown): unknown {
  if (cell instanceof ArrayBuffer) return { $bytes: toBase64(new Uint8Array(cell)) };
  if (ArrayBuffer.isView(cell)) return { $bytes: toBase64(new Uint8Array(cell.buffer, cell.byteOffset, cell.byteLength)) };
  if (Array.isArray(cell)) return { $bytes: toBase64(Uint8Array.from(cell as number[])) };
  return cell;
}

async function readJson(request: Request): Promise<{ ok: true; value: unknown } | { ok: false; response: Response }> {
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) {
    return { ok: false, response: json({ error: 'unsupported_media_type' }, 415) };
  }
  const declared = Number(request.headers.get('content-length') ?? 0);
  if (declared > MAX_BODY_BYTES) return { ok: false, response: json({ error: 'payload_too_large' }, 413) };
  let raw: string;
  try {
    raw = await request.text();
  } catch {
    return { ok: false, response: json({ error: 'invalid_json' }, 400) };
  }
  if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) return { ok: false, response: json({ error: 'payload_too_large' }, 413) };
  try {
    return { ok: true, value: JSON.parse(raw) };
  } catch {
    return { ok: false, response: json({ error: 'invalid_json' }, 400) };
  }
}

/** SQLite/D1 errors the website needs (constraint and trigger names); anything else stays generic. */
function sqlErrorMessage(error: unknown): string | null {
  const message = error instanceof Error ? error.message : '';
  if (!message.startsWith('D1_ERROR')) return null;
  return message.slice(0, 500);
}

async function runQuery(request: Request, env: Env): Promise<Response> {
  if (!tokenConfigured(env)) return json({ error: 'service_unavailable' }, 503);
  if (!authorized(request, env)) return json({ error: 'unauthorized' }, 401);
  const body = await readJson(request);
  if (!body.ok) return body.response;
  const query = parseQuery(body.value);
  if (!query) return json({ error: 'invalid_query' }, 400);

  try {
    const statement = env.DB.prepare(query.sql).bind(...query.params.map(bindValue));
    if (query.mode === 'run') {
      const result = await statement.run();
      return json({ changes: result.meta?.changes ?? 0 });
    }
    const [columns, ...rows] = await statement.raw({ columnNames: true });
    return json({ columns, rows: rows.map((row) => (row as unknown[]).map(encodeCell)) });
  } catch (error) {
    const message = sqlErrorMessage(error);
    // Constraint and trigger messages go back so the app can answer "taken" etc.
    // Nothing else (no stack, no SQL, no parameters) leaves the Worker.
    if (message) return json({ error: 'd1_error', message }, 400);
    return json({ error: 'database_unavailable' }, 503);
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/internal/health' && request.method === 'GET') {
      if (!tokenConfigured(env)) return json({ error: 'service_unavailable' }, 503);
      if (!authorized(request, env)) return json({ error: 'unauthorized' }, 401);
      try {
        await env.DB.prepare('SELECT 1 AS ok').first();
        return json({ ok: true });
      } catch {
        return json({ error: 'database_unavailable' }, 503);
      }
    }
    if (url.pathname === '/internal/d1/query' && request.method === 'POST') return runQuery(request, env);
    return json({ error: 'not_found' }, 404);
  },
};

export const __test__ = { authorized, constantTimeEqual, parseQuery, bindValue, encodeCell, sqlErrorMessage };
