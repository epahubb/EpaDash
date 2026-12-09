import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.js";

export function createDatabase(databaseUrl: string, poolMax: number, statementTimeoutMs: number) {
  const url = new URL(databaseUrl);
  url.searchParams.set("statement_timeout", String(statementTimeoutMs));
  const adapter = new PrismaPg({
    connectionString: url.toString(),
    max: poolMax,
    connectionTimeoutMillis: 3000,
    query_timeout: statementTimeoutMs,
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
