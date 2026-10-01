import { getDatabaseConfig } from "./config";
import { DatabaseAdapter } from "./types";
import { PrismaPostgresAdapter } from "./prisma-postgres";

const globalForDb = globalThis as unknown as {
  dbAdapter: DatabaseAdapter | undefined;
};

export function getDatabase(): DatabaseAdapter {
  const config = getDatabaseConfig();

  // In production, keep a single global adapter instance
  if (process.env.NODE_ENV === "production") {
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
    const adapterInstance = new PrismaPostgresAdapter(config.postgresUrl);
    globalForDb.dbAdapter = adapterInstance;
    return adapterInstance;
  }

  // In development, create fresh adapter instance so module code edits reflect immediately
  return new PrismaPostgresAdapter(config.postgresUrl);
}

export const db: DatabaseAdapter = new Proxy({} as DatabaseAdapter, {
  get(target, prop, receiver) {
    const adapter = getDatabase();
    const value = Reflect.get(adapter, prop, receiver);
    if (typeof value === "function") {
      return value.bind(adapter);
    }
    return value;
  },
});

export * from "./types";
export * from "./config";

