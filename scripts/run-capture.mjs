import { spawn } from "node:child_process";
import fs from "node:fs";
import fsPromises from "node:fs/promises";
import path from "node:path";

function usage() {
  console.error(
    "Usage: node scripts/run-capture.mjs --out <path> -- <command> [args...]"
  );
}

const args = process.argv.slice(2);
const outIndex = args.indexOf("--out");
if (outIndex === -1 || outIndex === args.length - 1) {
  usage();
  process.exit(2);
}

const outPath = args[outIndex + 1];
const commandArgs = args.slice(outIndex + 2);
if (commandArgs[0] === "--") commandArgs.shift();
if (commandArgs.length === 0) {
  usage();
  process.exit(2);
}

await fsPromises.mkdir(path.dirname(outPath), { recursive: true });
const out = fs.createWriteStream(outPath, { encoding: "utf8" });

const child = spawn(commandArgs[0], commandArgs.slice(1), {
  shell: true,
  stdio: ["ignore", "pipe", "inherit"],
});

child.stdout.on("data", (chunk) => {
  process.stdout.write(chunk);
  out.write(chunk);
});

child.on("close", (code) => {
  out.end(() => {
    if (code && code !== 0) {
      console.error(`Captured output to ${outPath} (exit ${code} ignored).`);
    } else {
      console.error(`Captured output to ${outPath}.`);
    }
    process.exit(0);
  });
});
