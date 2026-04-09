import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

function fail(message) {
  console.error(message);
  process.exit(1);
}

const packageJsonPath = resolve(process.cwd(), "package.json");
const packageJson = JSON.parse(readFileSync(packageJsonPath, "utf8"));
const packageManager = String(packageJson.packageManager || "").trim();

if (!packageManager) {
  process.exit(0);
}

const [managerName, expectedVersion] = packageManager.split("@");
if (!managerName || !expectedVersion) {
  fail(`Invalid packageManager value in package.json: "${packageManager}"`);
}

function detectRunningPackageManager() {
  const execPath = String(process.env.npm_execpath || "").trim();

  if (execPath) {
    const npmPackageJsonPath = resolve(dirname(execPath), "..", "package.json");
    if (existsSync(npmPackageJsonPath)) {
      try {
        const npmPackageJson = JSON.parse(readFileSync(npmPackageJsonPath, "utf8"));
        const detectedVersion = String(npmPackageJson.version || "").trim();
        if (detectedVersion) {
          return {
            name: "npm",
            version: detectedVersion,
          };
        }
      } catch {
        // Fall back to user agent parsing below.
      }
    }
  }

  const userAgent = String(process.env.npm_config_user_agent || "").trim();
  const [detected] = userAgent.split(" ");
  const [name = "unknown", version = "unknown"] = detected.split("/");
  return { name, version };
}

const runningPackageManager = detectRunningPackageManager();
const actualPrefix = `${runningPackageManager.name}/${runningPackageManager.version}`;

if (
  runningPackageManager.name === managerName
  && runningPackageManager.version === expectedVersion
) {
  process.exit(0);
}

fail(
  [
    `This repo is pinned to ${packageManager}.`,
    `Detected package manager: ${actualPrefix}.`,
    `Use "npx -y ${packageManager} install" (or "npx -y ${packageManager} ci") so package-lock.json stays in sync with the pre-push checks.`,
  ].join("\n")
);
