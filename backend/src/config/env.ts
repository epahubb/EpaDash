import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  HOST: z.string().trim().min(1).default("127.0.0.1"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DB_POOL_MAX: z.coerce.number().int().positive().default(10),
  DB_STATEMENT_TIMEOUT_MS: z.coerce.number().int().positive().max(2_147_483_647).default(3000),
  DATABASE_URL: z.string().refine((value) => {
    if (!URL.canParse(value)) return false;
    const url = new URL(value);
    return ["postgresql:", "postgres:"].includes(url.protocol)
      && Boolean(url.hostname && url.username && url.pathname.length > 1);
  }),
}).refine(({ NODE_ENV, DATABASE_URL }) => {
  if (NODE_ENV !== "production") return true;
  if (!URL.canParse(DATABASE_URL)) return false;
  const { searchParams } = new URL(DATABASE_URL);
  const modes = searchParams.getAll("sslmode");
  return modes.length === 1 && modes[0] === "verify-full" && !searchParams.has("ssl");
}, { path: ["DATABASE_URL"], message: "Production requires sslmode=verify-full." });

export function readEnvironment(values: NodeJS.ProcessEnv) {
  const result = schema.safeParse(values);
  if (!result.success) {
    const keys = result.error.issues.map((issue) => issue.path.join("."));
    throw new Error(`Missing or invalid configuration: ${keys.join(", ")}`);
  }
  return result.data;
}
