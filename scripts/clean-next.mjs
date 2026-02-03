import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptsDir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(scriptsDir, "..");

async function rmrf(relativePath) {
  const target = path.join(root, relativePath);
  try {
    await fs.rm(target, { recursive: true, force: true });
  } catch {
    // ignore
  }
}

async function rmAllNextNodeModules() {
  const nextDir = path.join(root, ".next");
  try {
    const stat = await fs.stat(nextDir);
    if (!stat.isDirectory()) return;
  } catch {
    return;
  }

  const walk = async (dir) => {
    let entries = [];
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }

    await Promise.all(entries.map(async (entry) => {
      if (!entry.isDirectory()) return;
      const full = path.join(dir, entry.name);
      if (entry.name === "node_modules") {
        // remove the entire directory (often contains Turbopack junctions)
        try {
          await fs.rm(full, { recursive: true, force: true });
        } catch {
          // ignore
        }
        return;
      }
      await walk(full);
    }));
  };

  await walk(nextDir);
}

// Turbopack on Windows can crash if it tries to create a junction and a stale
// directory already exists in `.next/*/node_modules/*`. Clean those locations
// before booting the dev server.
await rmrf(".next/node_modules");
await rmrf(".next/dev/node_modules");
await rmAllNextNodeModules();
