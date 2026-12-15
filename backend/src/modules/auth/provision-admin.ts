import { readEnvironment } from "../../config/env.js";
import { createDatabase } from "../../database/client.js";
import { HttpError } from "../../middleware/errors.js";
import { log } from "../../middleware/logging.js";
import { createEmailSender } from "./email.js";
import { invitation } from "./routes.js";
import { createAuthService } from "./service.js";
import { readAccessTokenKey } from "./access-tokens.js";

async function provision() {
  const env = readEnvironment(process.env);
  const accessTokenKey = readAccessTokenKey(process.env, env.NODE_ENV === "production");
  if (!process.env.SMTP_HOST) throw new Error("Missing or invalid configuration: SMTP_HOST");
  const { values } = requireInvitation();
  const operator = process.env.ADMIN_PROVISIONED_BY?.trim();
  if (!operator) throw new Error("Missing or invalid configuration: ADMIN_PROVISIONED_BY");
  const canProvision = process.env.ADMIN_CAN_PROVISION === "true";
  const sendEmail = createEmailSender(process.env, env.NODE_ENV === "production");
  const database = createDatabase(env.DATABASE_URL, env.DB_POOL_MAX, env.DB_STATEMENT_TIMEOUT_MS);
  try {
    const service = createAuthService(database.client, sendEmail, log, accessTokenKey);
    const result = await service.register({ ...values, role: "admin", canProvision });
    log("info", "auth.admin_invitation_queued", { accountId: result.accountId, operator, canProvision });
  } finally {
    await database.disconnect();
  }
}

function requireInvitation() {
  const result = invitation.safeParse({ name: process.env.ADMIN_NAME, email: process.env.ADMIN_EMAIL });
  if (!result.success) throw new Error("Missing or invalid configuration: ADMIN_NAME, ADMIN_EMAIL");
  return { values: result.data };
}

void provision().catch((error: unknown) => {
  const message = error instanceof HttpError ||
    (error instanceof Error && error.message.startsWith("Missing or invalid configuration:"))
    ? error.message : "Administrator provisioning failed.";
  log("error", "auth.admin_invitation_failed", { message });
  process.exitCode = 1;
});
