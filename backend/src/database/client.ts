import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.js";

export function createDatabase(databaseUrl: string) {
  const adapter = new PrismaPg({
    connectionString: databaseUrl,
    connectionTimeoutMillis: 3000,
    query_timeout: 3000,
  });
  const client = new PrismaClient({ adapter });
  return {
    client,
    async check() {
      await client.$queryRaw`SELECT 1`;
    },
    disconnect() {
      return client.$disconnect();
    },
  };
}
