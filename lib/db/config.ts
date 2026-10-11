import { getEffectiveDbSchema, normalizePostgresUrl } from "../prisma";

export type DatabaseType = "postgres";

export interface DatabaseConfig {
  type: DatabaseType;
  postgresUrl: string;
  schema: string;
}

export function getDatabaseConfig(): DatabaseConfig {
  const rawUrl =
    process.env.POSTGRES_URL ||
    process.env.DATABASE_URL ||
    "postgresql://postgres:postgres@localhost:5432/plaid_pfm";

  const schema = getEffectiveDbSchema();
  const postgresUrl = normalizePostgresUrl(rawUrl, schema);

  return {
    type: "postgres",
    postgresUrl,
    schema,
  };
}
