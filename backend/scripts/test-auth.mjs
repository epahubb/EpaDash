import { spawnSync } from "node:child_process";

const url = process.env.AUTH_TEST_DATABASE_URL;
if (!URL.canParse(url ?? "") || !/^\/epadash_auth_test_[a-z0-9_]+$/.test(new URL(url).pathname)) {
  process.stderr.write("Set AUTH_TEST_DATABASE_URL to a migrated disposable epadash_auth_test_* database.\n");
  process.exit(1);
}

const result = spawnSync(process.execPath, ["node_modules/vitest/vitest.mjs", "run", "tests/auth.test.ts"], {
  stdio: "inherit",
});
process.exitCode = result.status ?? 1;
