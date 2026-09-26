import path from "path";

export type DatabaseType = "sqlite" | "postgres";

export interface DatabaseConfig {
  type: DatabaseType;
  sqlitePath: string;
  postgresUrl?: string;
}

export function getDatabaseConfig(): DatabaseConfig {
  const postgresUrl =
    process.env.POSTGRES_URL ||
    (process.env.DATABASE_URL?.startsWith("postgres://") ||
    process.env.DATABASE_URL?.startsWith("postgresql://")
      ? process.env.DATABASE_URL
      : undefined);

  const defaultType: DatabaseType = postgresUrl ? "postgres" : "sqlite";
  const envType = (
    process.env.NEXT_PUBLIC_DATABASE_TYPE ||
    process.env.DATABASE_TYPE ||
    defaultType
  ).toLowerCase();
  const type: DatabaseType =
    envType === "postgres" || envType === "postgresql" ? "postgres" : "sqlite";

  const sqlitePath =
    process.env.SQLITE_PATH ||
    (process.env.DATABASE_URL &&
    !process.env.DATABASE_URL.startsWith("postgres://") &&
    !process.env.DATABASE_URL.startsWith("postgresql://")
      ? process.env.DATABASE_URL
      : path.join(process.cwd(), "data", "pfm.db"));

  return {
    type,
    sqlitePath,
    postgresUrl,
  };
}
