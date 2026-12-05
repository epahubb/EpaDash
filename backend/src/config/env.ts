import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  HOST: z.string().trim().min(1).default("127.0.0.1"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_URL: z.string().refine((value) => {
    if (!URL.canParse(value)) return false;
    const url = new URL(value);
    return ["postgresql:", "postgres:"].includes(url.protocol)
      && Boolean(url.hostname && url.username && url.pathname.length > 1);
  }),
});

export function readEnvironment(values: NodeJS.ProcessEnv) {
  const result = schema.safeParse(values);
  if (!result.success) {
    const keys = result.error.issues.map((issue) => issue.path.join("."));
    throw new Error(`Missing or invalid configuration: ${keys.join(", ")}`);
  }
  return result.data;
}
