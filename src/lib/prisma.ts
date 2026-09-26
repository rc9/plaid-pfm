import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
  prismaClientsByUrl: Map<string, PrismaClient> | undefined;
};

/**
 * Normalizes PostgreSQL connection strings for Prisma.
 * Appends `pgbouncer=true` to prevent PostgreSQL error 42P05:
 * ("prepared statement 'sX' already exists") when running in serverless,
 * pooled, or concurrent connection environments.
 */
export function normalizePostgresUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    if (!parsed.searchParams.has("pgbouncer")) {
      parsed.searchParams.set("pgbouncer", "true");
    }
    return parsed.toString();
  } catch {
    if (!rawUrl.includes("pgbouncer=true")) {
      const sep = rawUrl.includes("?") ? "&" : "?";
      return `${rawUrl}${sep}pgbouncer=true`;
    }
    return rawUrl;
  }
}

export function getPrismaClient(datasourceUrl?: string): PrismaClient {
  const rawUrl =
    datasourceUrl ||
    process.env.POSTGRES_URL ||
    process.env.DATABASE_URL;

  const url = rawUrl ? normalizePostgresUrl(rawUrl) : undefined;
  const cacheKey = url || "default";

  if (!globalForPrisma.prismaClientsByUrl) {
    globalForPrisma.prismaClientsByUrl = new Map();
  }

  const existing = globalForPrisma.prismaClientsByUrl.get(cacheKey);
  if (existing) {
    return existing;
  }

  const client = new PrismaClient(
    url ? { datasourceUrl: url } : undefined
  );

  globalForPrisma.prismaClientsByUrl.set(cacheKey, client);
  if (!globalForPrisma.prisma) {
    globalForPrisma.prisma = client;
  }

  return client;
}

export const prisma = getPrismaClient();
