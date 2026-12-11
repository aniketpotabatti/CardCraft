import { defineConfig } from "@playwright/test";
import { randomUUID } from "node:crypto";
const port = Number(process.env.CARDCRAFT_TEST_PORT || 5198);
const baseURL = `http://127.0.0.1:${port}`;
// The review scenario publishes only to this run's loopback server.
process.env.CARDCRAFT_REVIEW_PUBLISH_KEY ??= randomUUID();

export default defineConfig({
  workers: 1,
  timeout: 90000,
  testDir: "./browser-tests",
  testMatch: "**/*.e2e.mjs",
  use: {
    baseURL,
    channel: process.env.CARDCRAFT_BROWSER_CHANNEL || undefined,
  },
  webServer: {
    command: `npm run dev -- --mode e2e --host 127.0.0.1 --port ${port} --strictPort`,
    url: baseURL,
    reuseExistingServer: false,
    env: { CARDCRAFT_REVIEW_DIR: "test-results/reviews" },
  },
});
