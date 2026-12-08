import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

declare const __non_webpack_require__: any;

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
  prismaClientsByUrl: Map<string, PrismaClient> | undefined;
};

/**
 * Determines the target database schema.
 * - Explicit POSTGRES_SCHEMA or DB_SCHEMA env var takes top precedence.
 * - In Vercel Preview environments (`VERCEL_ENV === "preview"`), defaults to "stage"
 *   to guarantee that staging/preview builds never accidentally touch prod.
 * - In Vercel Production (`VERCEL_ENV === "production"`) or local default, uses "public".
 */
export function getEffectiveDbSchema(): string {
  if (process.env.POSTGRES_SCHEMA) return process.env.POSTGRES_SCHEMA;
  if (process.env.DB_SCHEMA) return process.env.DB_SCHEMA;
  if (process.env.VERCEL_ENV === "preview") return "stage";
  return "public";
}

/**
 * Normalizes PostgreSQL connection strings for Prisma.
 * Appends `pgbouncer=true` to prevent PostgreSQL error 42P05:
 * ("prepared statement 'sX' already exists") when running in serverless,
 * pooled, or concurrent connection environments.
 * Ensures the target schema is specified (?schema=stage or ?schema=public).
 * Adds `uselibpqcompat=true` when `sslmode` is `prefer`, `require`, or `verify-ca`
 * so `pg` / `@prisma/adapter-pg` uses standard libpq SSL semantics instead of
 * treating `sslmode=require` as `verify-full` (which fails against Supabase's
 * self-signed certificate chain).
 */
export function normalizePostgresUrl(rawUrl: string, targetSchema?: string): string {
  const schema = targetSchema || getEffectiveDbSchema();
  try {
    const parsed = new URL(rawUrl);
    if (!parsed.searchParams.has("pgbouncer")) {
      parsed.searchParams.set("pgbouncer", "true");
    }
    if (targetSchema || !parsed.searchParams.has("schema")) {
      parsed.searchParams.set("schema", schema);
    }
    const sslMode = parsed.searchParams.get("sslmode");
    if (
      sslMode &&
      (sslMode === "prefer" || sslMode === "require" || sslMode === "verify-ca") &&
      !parsed.searchParams.has("uselibpqcompat")
    ) {
      parsed.searchParams.set("uselibpqcompat", "true");
    }
    return parsed.toString();
  } catch {
    let res = rawUrl;
    if (!res.includes("pgbouncer=true")) {
      const sep = res.includes("?") ? "&" : "?";
      res = `${res}${sep}pgbouncer=true`;
    }
    if (targetSchema || !res.includes("schema=")) {
      const sep = res.includes("?") ? "&" : "?";
      res = `${res}${sep}schema=${schema}`;
    }
    if (
      /sslmode=(prefer|require|verify-ca)(&|$)/.test(res) &&
      !res.includes("uselibpqcompat=")
    ) {
      const sep = res.includes("?") ? "&" : "?";
      res = `${res}${sep}uselibpqcompat=true`;
    }
    return res;
  }
}

function createAdapter(url?: string): PrismaPg {
  const connectionString =
    url ||
    process.env.POSTGRES_URL ||
    process.env.DATABASE_URL ||
    "postgresql://localhost:5432/postgres";
  return new PrismaPg({ connectionString });
}

function instantiatePrismaClient(url?: string): PrismaClient {
  let ClientCtor: any = PrismaClient;
  const options = { adapter: createAdapter(url) };

  try {
    const probe = new ClientCtor(options);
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

  return new ClientCtor(options);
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
