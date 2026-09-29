export type DatabaseType = "postgres";

export interface DatabaseConfig {
  type: DatabaseType;
  postgresUrl: string;
}

export function getDatabaseConfig(): DatabaseConfig {
  const postgresUrl =
    process.env.POSTGRES_URL ||
    process.env.DATABASE_URL ||
    "postgresql://postgres:postgres@localhost:5432/plaid_pfm?schema=public";

  return {
    type: "postgres",
    postgresUrl,
  };
}

