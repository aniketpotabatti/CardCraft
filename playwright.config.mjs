import { defineConfig } from "@playwright/test";
const port = Number(process.env.CARDCRAFT_TEST_PORT || 5173);
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: "./browser-tests",
  testMatch: "**/*.e2e.mjs",
  use: {
    baseURL,
    channel: process.env.CARDCRAFT_BROWSER_CHANNEL || undefined,
  },
  webServer: {
    command: `npm run dev -- --host 127.0.0.1 --port ${port} --strictPort`,
    url: baseURL,
    reuseExistingServer: true,
  },
});
