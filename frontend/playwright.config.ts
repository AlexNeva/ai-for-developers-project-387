import { defineConfig } from "@playwright/test";
import { HOST_SECRET, HOST_TIMEZONE, PORT } from "./e2e/env.js";

// Every weekday is bookable 08:00-22:00 so that tomorrow always has free
// slots regardless of the day or time the suite runs.
const workingHours = JSON.stringify(
  Object.fromEntries(
    [
      "monday",
      "tuesday",
      "wednesday",
      "thursday",
      "friday",
      "saturday",
      "sunday",
    ].map((weekday) => [weekday, [{ start: "08:00", end: "22:00" }]]),
  ),
);

export default defineConfig({
  testDir: "./e2e",
  timeout: 30_000,
  retries: 0,
  workers: 1,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    // Traces are the review artifact of the browser check (этап 4): keep them
    // explicitly for every run, not only on failure.
    trace: "on",
    screenshot: "only-on-failure",
  },
  webServer: {
    // The backend serves the built frontend (frontend/dist) with SPA
    // fallback, so one process is enough for the full app. The database is
    // removed before start (not in a global setup) so the file is never
    // deleted under an already running server.
    command: "rm -f data/e2e.sqlite* && bun run src/index.ts",
    cwd: "../backend",
    url: `http://127.0.0.1:${PORT}/api/host-config`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
    env: {
      NODE_ENV: "production",
      PORT: String(PORT),
      HOST_SECRET,
      HOST_TIMEZONE,
      HOST_WORKING_HOURS: workingHours,
      DATABASE_PATH: "data/e2e.sqlite",
    },
  },
});
