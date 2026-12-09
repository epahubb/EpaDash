import { createApp } from "./app.js";
import { readEnvironment } from "./config/env.js";
import { createDatabase } from "./database/client.js";
import { log } from "./middleware/logging.js";

function start() {
  const env = readEnvironment(process.env);
  const database = createDatabase(env.DATABASE_URL, env.DB_POOL_MAX, env.DB_STATEMENT_TIMEOUT_MS);
  const server = createApp(database.check).listen(env.PORT, env.HOST, () => {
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
