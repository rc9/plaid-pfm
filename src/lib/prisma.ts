import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export function getPrismaClient(datasourceUrl?: string): PrismaClient {
  const url =
    datasourceUrl ||
    process.env.POSTGRES_URL ||
    process.env.DATABASE_URL;

  if (datasourceUrl) {
    return new PrismaClient({
      datasourceUrl: url,
    });
  }

  if (!globalForPrisma.prisma) {
    globalForPrisma.prisma = new PrismaClient(
      url ? { datasourceUrl: url } : undefined
    );
  }

  return globalForPrisma.prisma;
}

export const prisma = getPrismaClient();
