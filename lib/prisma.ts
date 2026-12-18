import { PrismaClient } from '@prisma/client';
import { PrismaD1 } from '@prisma/adapter-d1';
import { createRemoteD1 } from './d1-remote';

// Single PrismaClient for the whole app. The database is Cloudflare D1, reached
// through the gateway Worker (D1_GATEWAY_URL + D1_GATEWAY_TOKEN). In development,
// Next.js hot reload re-evaluates modules, so the instance is cached on globalThis.
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function createClient(): PrismaClient {
  const url = process.env.D1_GATEWAY_URL?.trim();
  const token = process.env.D1_GATEWAY_TOKEN?.trim();
  const log: ('warn' | 'error')[] = process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'];
  if (!url || !token) {
    // No database configured (preview/fixture builds). Any query fails clearly.
    return new PrismaClient({ log, adapter: new PrismaD1(missingDatabase() as never) });
  }
  // The adapter only calls prepare/bind/raw/run, which createRemoteD1 provides.
  return new PrismaClient({ log, adapter: new PrismaD1(createRemoteD1({ url, token }) as never) });
}

function missingDatabase() {
  const fail = async (): Promise<never> => {
    throw new Error('Database not configured: set D1_GATEWAY_URL and D1_GATEWAY_TOKEN');
  };
  const statement = { bind: () => statement, raw: fail, run: fail };
  return { prepare: () => statement };
}

export const prisma: PrismaClient = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}
