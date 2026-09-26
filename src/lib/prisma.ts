import { PrismaClient } from "@prisma/client";

declare const __non_webpack_require__: any;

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

function instantiatePrismaClient(url?: string): PrismaClient {
  let ClientCtor: any = PrismaClient;

  try {
    const probe = new ClientCtor(url ? { datasourceUrl: url } : undefined);
    // If static @prisma/client is missing the 'user' model due to bundler / dev server caching
    if (!(probe as any).user) {
      try {
        const dynamicRequire =
          typeof __non_webpack_require__ !== "undefined"
            ? __non_webpack_require__
            : eval("require");
        const dynamicModule = dynamicRequire(".prisma/client");
        if (dynamicModule && dynamicModule.PrismaClient) {
          ClientCtor = dynamicModule.PrismaClient;
        }
      } catch {}
    } else {
      return probe;
    }
  } catch {}

  return new ClientCtor(url ? { datasourceUrl: url } : undefined);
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
  // Verify cached instance has the 'user' model (evict if stale dev cache)
  if (existing && (existing as any).user) {
    return existing;
  }

  const client = instantiatePrismaClient(url);

  globalForPrisma.prismaClientsByUrl.set(cacheKey, client);
  if (!globalForPrisma.prisma || !(globalForPrisma.prisma as any).user) {
    globalForPrisma.prisma = client;
  }

  return client;
}

export const prisma = getPrismaClient();
