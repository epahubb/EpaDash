import { defineConfig } from "prisma/config";

function migrationDatabaseUrl(values: NodeJS.ProcessEnv) {
  const migrationUrl = values.MIGRATION_DATABASE_URL;
  if (values.NODE_ENV !== "production") return migrationUrl ?? values.DATABASE_URL;
  // Prisma can generate its client without a datasource. Database commands require one.
  if (!migrationUrl) return undefined;
  if (URL.canParse(migrationUrl)) {
    const url = new URL(migrationUrl);
    const modes = url.searchParams.getAll("sslmode");
    const certificateModes = url.searchParams.getAll("sslaccept");
    if (["postgresql:", "postgres:"].includes(url.protocol)
        && url.hostname && url.username && url.pathname.length > 1
        && modes.length === 1 && modes[0] === "require"
        && certificateModes.length === 1 && certificateModes[0] === "strict") {
      return migrationUrl;
    }
  }
  throw new Error("MIGRATION_DATABASE_URL must be a direct PostgreSQL URL with sslmode=require and sslaccept=strict in production.");
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: { url: migrationDatabaseUrl(process.env) },
});
