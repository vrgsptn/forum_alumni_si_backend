import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { env } from "./env";

const adapter = new PrismaPg({
  connectionString: env.DATABASE_URL,
});

export const prisma = new PrismaClient({
  adapter,
});

export async function checkDatabaseHealth(): Promise<boolean> {
  await prisma.$queryRaw`SELECT 1`;
  return true;
}
