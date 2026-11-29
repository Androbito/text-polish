import { defineConfig } from "@playwright/test";


export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  retries: 0,
  workers: 1, // one persistent extension context at a time
  reporter: [["list"], ["html", { open: "never" }]],
  projects: [
    {
      // Chromium + production code with a deterministic fake LanguageModel compiled in (dist-e2e).
      name: "chromium-fake",
      testIgnore: /real\.spec\.ts/,
      use: { channel: undefined },
    },
    {
      // Real on-device Gemini Nano. Requires a Chrome build that still accepts --load-extension
      // (Chrome for Testing / Chromium with the component) — skipped automatically when the model is absent.
      name: "chrome-real",
      testMatch: /real\.spec\.ts/,
    },
  ],
});
