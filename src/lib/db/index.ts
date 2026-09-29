import { getDatabaseConfig } from "./config";
import { DatabaseAdapter } from "./types";
import { PrismaPostgresAdapter } from "./prisma-postgres";

const globalForDb = globalThis as unknown as {
  dbAdapter: DatabaseAdapter | undefined;
};

export function getDatabase(): DatabaseAdapter {
  if (globalForDb.dbAdapter) {
    if (
      (globalForDb.dbAdapter as any).prisma &&
      !(globalForDb.dbAdapter as any).prisma.user
    ) {
      globalForDb.dbAdapter = undefined;
    } else {
      return globalForDb.dbAdapter;
    }
  }

  const config = getDatabaseConfig();
  console.log("[DB] Initializing PostgreSQL database adapter via Prisma");
  const adapterInstance = new PrismaPostgresAdapter(config.postgresUrl);

  globalForDb.dbAdapter = adapterInstance;
  return adapterInstance;
}

export const db = getDatabase();

export * from "./types";
export * from "./config";

