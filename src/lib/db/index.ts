import { getDatabaseConfig } from "./config";
import { DatabaseAdapter } from "./types";
import { SqliteAdapter } from "./sqlite";
import { PrismaPostgresAdapter } from "./prisma-postgres";

let adapterInstance: DatabaseAdapter | null = null;

export function getDatabase(): DatabaseAdapter {
  if (adapterInstance) {
    return adapterInstance;
  }

  const config = getDatabaseConfig();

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

  return adapterInstance;
}

export const db = getDatabase();

export * from "./types";
export * from "./config";
