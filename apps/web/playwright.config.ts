import { defineConfig, devices } from "@playwright/test";

/**
 * Runs against the REAL `output: "export"` static build (SPEC §11: the CI
 * echo no-op this replaces). `webServer` builds nothing itself — CI runs
 * `pnpm --filter @chaff/web build` first so the zero-functions gate and
 * these tests share one build — it only serves the committed `out/`
 * directory (scripts/serve-out.mjs, a plain static file server).
 */
const PORT = Number(process.env.CHAFF_E2E_PORT ?? 4173);
const BASE = `http://localhost:${String(PORT)}`;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: {
    baseURL: BASE,
    trace: "retain-on-failure",
  },
  webServer: {
    command: "node scripts/serve-out.mjs",
    env: { PORT: String(PORT) },
    url: `${BASE}/`,
    // Never reuse: a stranger's server already bound to this port would make
    // every assertion here run against a DIFFERENT project's HTML and report
    // failures that have nothing to do with this repo. Failing to bind is the
    // correct, loud outcome. Override the port with CHAFF_E2E_PORT.
    reuseExistingServer: false,
    timeout: 30_000,
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
