// A Cloudflare D1 database reached over HTTPS through our gateway Worker
// (cloudflare/d1-worker). The website runs on Vercel, where no D1 binding
// exists, so this implements the small part of the D1 API that
// @prisma/adapter-d1 5.22 uses: prepare(sql).bind(...args), then raw() or run().
// Server only: it carries the gateway token.

const QUERY_PATH = '/internal/d1/query';
const TIMEOUT_MS = 15_000;

type EncodedBytes = { $bytes: string };
type WireParam = string | number | boolean | null | EncodedBytes;
type RawResponse = { columns: string[]; rows: unknown[][] };
type RunResponse = { changes: number };

export interface RemoteD1Config {
  url: string;
  token: string;
  fetchImpl?: typeof fetch;
}

/** The pieces of the D1 statement API the Prisma adapter calls. */
export interface RemoteD1Statement {
  bind(...values: unknown[]): RemoteD1Statement;
  raw(options?: { columnNames?: boolean }): Promise<unknown[][]>;
  run(): Promise<{ meta: { changes: number } }>;
}

export interface RemoteD1Database {
  prepare(sql: string): RemoteD1Statement;
}

function isLocalHost(host: string): boolean {
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
}

/** Checks the gateway address: HTTPS only, except a Worker running on this computer. */
export function gatewayEndpoint(rawUrl: string): string {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error('D1_GATEWAY_URL is not a valid URL');
  }
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && isLocalHost(url.hostname))) {
    throw new Error('D1_GATEWAY_URL must use https');
  }
  if (url.username || url.password || url.search || url.hash) throw new Error('D1_GATEWAY_URL must be a plain origin');
  return `${url.origin}${url.pathname.replace(/\/+$/, '')}${QUERY_PATH}`;
}

export function encodeParam(value: unknown): WireParam {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('D1 parameter is not a finite number');
    return value;
  }
  if (typeof value === 'bigint') return value.toString();
  // The adapter turns Bytes into a plain number array; Buffers also arrive here.
  if (value instanceof Uint8Array) return { $bytes: Buffer.from(value).toString('base64') };
  if (Array.isArray(value)) return { $bytes: Buffer.from(Uint8Array.from(value as number[])).toString('base64') };
  if (value instanceof ArrayBuffer) return { $bytes: Buffer.from(new Uint8Array(value)).toString('base64') };
  throw new Error(`Unsupported D1 parameter type: ${typeof value}`);
}

function isEncodedBytes(value: unknown): value is EncodedBytes {
  return !!value && typeof value === 'object' && !Array.isArray(value) && typeof (value as EncodedBytes).$bytes === 'string';
}

/** Blobs come back as base64; the adapter expects a number array, as D1 itself returns. */
export function decodeCell(cell: unknown): unknown {
  if (!isEncodedBytes(cell)) return cell;
  return Array.from(Buffer.from(cell.$bytes, 'base64'));
}

export function createRemoteD1(config: RemoteD1Config): RemoteD1Database {
  const endpoint = gatewayEndpoint(config.url);
  if (!config.token || config.token.length < 32) throw new Error('D1_GATEWAY_TOKEN is missing or too short');
  const doFetch = config.fetchImpl ?? fetch;

  async function call<T>(sql: string, params: WireParam[], mode: 'raw' | 'run'): Promise<T> {
    let res: Response;
    try {
      res = await doFetch(endpoint, {
        method: 'POST',
        headers: { authorization: `Bearer ${config.token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ sql, params, mode }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
        cache: 'no-store',
      });
    } catch (err) {
      throw new Error(`D1 gateway unreachable: ${err instanceof Error ? err.name : 'error'}`);
    }
    const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (res.ok && body) return body as T;
    // SQL errors keep D1's own message ("D1_ERROR: UNIQUE constraint failed: ..."),
    // which the Prisma adapter turns into the usual Prisma error codes.
    if (body?.error === 'd1_error' && typeof body.message === 'string') throw new Error(body.message);
    throw new Error(`D1 gateway error ${res.status}${typeof body?.error === 'string' ? `: ${body.error}` : ''}`);
  }

  return {
    prepare(sql: string): RemoteD1Statement {
      let params: WireParam[] = [];
      const statement: RemoteD1Statement = {
        bind(...values: unknown[]) {
          params = values.map(encodeParam);
          return statement;
        },
        async raw() {
          const out = await call<RawResponse>(sql, params, 'raw');
          return [out.columns, ...out.rows.map((row) => row.map(decodeCell))];
        },
        async run() {
          const out = await call<RunResponse>(sql, params, 'run');
          return { meta: { changes: Number(out.changes ?? 0) } };
        },
      };
      return statement;
    },
  };
}
