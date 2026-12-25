import { createApp } from "./app.js";
import { readEnvironment } from "./config/env.js";
import { createDatabase } from "./database/client.js";
import { log } from "./middleware/logging.js";
import { createEmailSender } from "./modules/auth/email.js";
import { createAuthService } from "./modules/auth/service.js";
import { readAccessTokenKey } from "./modules/auth/access-tokens.js";
import { createAccountService } from "./modules/accounts/service.js";
import { createBusinessService } from "./modules/businesses/service.js";
import { createBookingService } from "./modules/bookings/service.js";
import { createRoutingAdapter } from "./modules/bookings/routing.js";

function start() {
  const env = readEnvironment(process.env);
  const accessTokenKey = readAccessTokenKey(process.env, env.NODE_ENV === "production");
  const sendEmail = createEmailSender(process.env, env.NODE_ENV === "production");
  const database = createDatabase(env.DATABASE_URL, env.DB_POOL_MAX, env.DB_STATEMENT_TIMEOUT_MS);
  const auth = createAuthService(database.client, sendEmail, log, accessTokenKey);
  const accounts = createAccountService(database.client);
  const businesses = createBusinessService(database.client);
  const bookings = createBookingService(database.client, createRoutingAdapter(process.env, env.NODE_ENV));
  const server = createApp(database.check, log, auth, accounts, businesses, bookings).listen(env.PORT, env.HOST, () => {
    log("info", "server.started", { host: env.HOST, port: env.PORT });
  });

  server.on("error", (error: NodeJS.ErrnoException) => {
    log("error", "server.listen_failed", { code: error.code });
    process.exitCode = 1;
  });

  let stopping = false;
  function shutdown(signal: string) {
    if (stopping) return;
    stopping = true;
    const timeout = setTimeout(() => {
      log("error", "server.shutdown_timeout");
      process.exit(1);
    }, 10_000).unref();
    server.close(async (error) => {
      try {
        await database.disconnect();
        if (error) throw error;
        log("info", "server.stopped", { signal });
      } catch {
        log("error", "server.shutdown_failed");
        process.exitCode = 1;
      } finally {
        clearTimeout(timeout);
      }
    });
  }
  process.once("SIGINT", () => shutdown("SIGINT"));
  process.once("SIGTERM", () => shutdown("SIGTERM"));
}

try {
  start();
} catch (error) {
  log("error", "server.configuration_failed", {
    message: error instanceof Error && error.message.startsWith("Missing or invalid configuration:")
      ? error.message : "Server configuration could not be loaded.",
  });
  process.exitCode = 1;
}
