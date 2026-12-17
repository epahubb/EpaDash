// Cross-application Playwright configuration baseline (Section 5 & 16)
export default {
  testDir: "./tests",
  timeout: 30_000,
  retries: 1,
  use: {
    headless: true,
    viewport: { width: 1280, height: 720 },
  },
  projects: [
    { name: "customer", use: { baseURL: "http://localhost:3001" } },
    { name: "rider", use: { baseURL: "http://localhost:3002" } },
    { name: "business", use: { baseURL: "http://localhost:3003" } },
    { name: "admin", use: { baseURL: "http://localhost:3004" } },
  ],
};

