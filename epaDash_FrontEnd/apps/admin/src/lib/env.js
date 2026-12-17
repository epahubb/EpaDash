import { validateEnv } from "@epadash/config";

export const env = validateEnv({
  env: import.meta.env,
  strict: import.meta.env.PROD,
});

