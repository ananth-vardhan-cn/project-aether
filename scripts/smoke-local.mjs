import { spawn } from "node:child_process";

const PORT = process.env.SMOKE_PORT || String(3200 + Math.floor(Math.random() * 400));
const BASE_URL = `http://127.0.0.1:${PORT}`;
const START_TIMEOUT_MS = 120000;
const CHECK_INTERVAL_MS = 1500;

const ROUTES = [
  "/",
  "/studio",
  "/marketplace",
  "/components",
  "/pricing",
  "/images",
];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForServerReady(baseUrl, timeoutMs) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const response = await fetch(`${baseUrl}/`);
      if (response.ok) return;
    } catch {
      // Retry until timeout.
    }
    await sleep(CHECK_INTERVAL_MS);
  }
  throw new Error(`Timed out waiting for dev server at ${baseUrl}`);
}

async function verifyRoutes(baseUrl, routes) {
  const failures = [];
  for (const route of routes) {
    const url = `${baseUrl}${route}`;
    try {
      const response = await fetch(url);
      if (!response.ok) {
        failures.push(`${route} -> HTTP ${response.status}`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      failures.push(`${route} -> ${message}`);
    }
  }

  if (failures.length > 0) {
    throw new Error(`Smoke checks failed:\n- ${failures.join("\n- ")}`);
  }
}

async function main() {
  const useWindowsShell = process.platform === "win32";
  const command = useWindowsShell ? "npx.cmd" : "npx";
  const dev = spawn(
    command,
    ["next", "start", "--port", String(PORT)],
    {
      stdio: "inherit",
      env: process.env,
      shell: useWindowsShell,
    }
  );

  try {
    await waitForServerReady(BASE_URL, START_TIMEOUT_MS);
    await verifyRoutes(BASE_URL, ROUTES);
    console.log("Smoke checks passed.");
  } finally {
    if (!dev.killed) {
      dev.kill();
    }
  }
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(message);
  process.exit(1);
});
