import { getDatabaseConfig } from "./config";
import { DatabaseAdapter } from "./types";
import { SqliteAdapter } from "./sqlite";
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
  let adapterInstance: DatabaseAdapter;

  if (config.type === "postgres") {
    if (!config.postgresUrl) {
      throw new Error("Database type is 'postgres' but neither POSTGRES_URL nor DATABASE_URL is set");
    }
    console.log("[DB] Initializing PostgreSQL database adapter via Prisma");
    adapterInstance = new PrismaPostgresAdapter(config.postgresUrl);
  } else {
    console.log(`[DB] Initializing SQLite database adapter at: ${config.sqlitePath}`);
    adapterInstance = new SqliteAdapter(config.sqlitePath);
  }

  globalForDb.dbAdapter = adapterInstance;
  return adapterInstance;
}

export const db = getDatabase();

export * from "./types";
export * from "./config";
