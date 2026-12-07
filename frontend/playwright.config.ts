import { defineConfig } from "@playwright/test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

process.env.ROAMVANE_E2E_DATA_DIR ??= mkdtempSync(path.join(tmpdir(), "roamvane-e2e-"));

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 60_000,
  retries: 0,
  workers: 1,
  webServer: {
    command: "npm run build && node tests/e2e/server.mjs",
    url: "http://127.0.0.1:3000/api/v1/health",
    reuseExistingServer: false,
    timeout: 120_000,
  },
  use: {
    baseURL: "http://127.0.0.1:3000",
    trace: "on-first-retry",
  },
});
