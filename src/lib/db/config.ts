import path from "path";

export type DatabaseType = "sqlite" | "postgres";

export interface DatabaseConfig {
  type: DatabaseType;
  sqlitePath: string;
  postgresUrl?: string;
}

export function getDatabaseConfig(): DatabaseConfig {
  const envType = (process.env.DATABASE_TYPE || "sqlite").toLowerCase();
  const type: DatabaseType = envType === "postgres" || envType === "postgresql" ? "postgres" : "sqlite";

  const sqlitePath = process.env.SQLITE_PATH || 
    (process.env.DATABASE_URL && !process.env.DATABASE_URL.startsWith("postgres")
      ? process.env.DATABASE_URL
      : path.join(process.cwd(), "data", "pfm.db"));

  const postgresUrl = process.env.POSTGRES_URL || 
    (process.env.DATABASE_URL?.startsWith("postgres") ? process.env.DATABASE_URL : undefined);

  return {
    type,
    sqlitePath,
    postgresUrl,
  };
}
