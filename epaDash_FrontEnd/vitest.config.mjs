import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  esbuild: {
    jsx: "automatic",
  },
  resolve: {
    alias: {
      react: path.resolve(__dirname, "./apps/customer/node_modules/react"),
      "react-dom": path.resolve(__dirname, "./apps/customer/node_modules/react-dom"),
      "react-router-dom": path.resolve(__dirname, "./apps/customer/node_modules/react-router-dom"),
      "lucide-react": path.resolve(__dirname, "./apps/customer/node_modules/lucide-react"),
      zustand: path.resolve(__dirname, "./apps/customer/node_modules/zustand"),
      "@epadash/config": path.resolve(__dirname, "./packages/config/src/index.js"),
      "@epadash/design-tokens": path.resolve(__dirname, "./packages/design-tokens/src/index.js"),
      "@epadash/types": path.resolve(__dirname, "./packages/types/src/index.js"),
      "@epadash/validation": path.resolve(__dirname, "./packages/validation/src/index.js"),
      "@epadash/api-client": path.resolve(__dirname, "./packages/api-client/src/index.js"),
      "@epadash/auth": path.resolve(__dirname, "./packages/auth/src/index.js"),
      "@epadash/hooks": path.resolve(__dirname, "./packages/hooks/src/index.js"),
      "@epadash/ui": path.resolve(__dirname, "./packages/ui/src/index.js"),
      "@epadash/shared": path.resolve(__dirname, "./packages/shared/src/index.js"),
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./apps/customer/src/test/setup.js"],
    include: ["packages/**/*.test.{js,jsx}"],
  },
});
