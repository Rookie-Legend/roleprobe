import { PrismaPg } from "@prisma/adapter-pg";
import { parseEnv } from "@/lib/env";
import { PrismaClient } from "@/lib/generated/prisma/client";

// Next.js reloads modules in development. Keeping the client on globalThis
// stops every reload from opening another connection pool.
const globalForDb = globalThis as typeof globalThis & { prisma?: PrismaClient };

/** Created on first use, so `next build` does not need a database. */
export function getDb(): PrismaClient {
  globalForDb.prisma ??= new PrismaClient({
    adapter: new PrismaPg({
      connectionString: parseEnv(process.env).DATABASE_URL,
      connectionTimeoutMillis: 5_000,
    }),
  });
  return globalForDb.prisma;
}
