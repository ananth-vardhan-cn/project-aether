#!/usr/bin/env node
/* eslint-disable no-console */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

function formatBytes(bytes) {
  const units = ['B', 'KB', 'MB', 'GB'];
  let size = bytes;
  let u = 0;
  while (size >= 1024 && u < units.length - 1) {
    size /= 1024;
    u += 1;
  }
  const decimals = u === 0 ? 0 : u === 1 ? 1 : 2;
  return `${size.toFixed(decimals)} ${units[u]}`;
}

function walkFiles(dir) {
  /** @type {{ abs: string, rel: string, size: number }[]} */
  const out = [];
  /** @type {string[]} */
  const stack = [dir];

  while (stack.length) {
    const current = stack.pop();
    if (!current) continue;
    let entries;
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const ent of entries) {
      const abs = path.join(current, ent.name);
      if (ent.isDirectory()) {
        stack.push(abs);
        continue;
      }
      if (!ent.isFile()) continue;
      let stat;
      try {
        stat = fs.statSync(abs);
      } catch {
        continue;
      }
      out.push({ abs, rel: path.relative(process.cwd(), abs), size: stat.size });
    }
  }

  return out;
}

function readJsonIfExists(p) {
  try {
    if (!fs.existsSync(p)) return null;
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return null;
  }
}

function sumSizes(filesByRel, relPaths) {
  let total = 0;
  for (const rel of relPaths) {
    const norm = rel.replaceAll('/', path.sep);
    const hit = filesByRel.get(path.join('.next', norm)) || filesByRel.get(norm) || filesByRel.get(rel);
    if (hit) total += hit.size;
  }
  return total;
}

function runBuild() {
  const env = { ...process.env };
  env.NEXT_PRIVATE_WORKER_COUNT ??= '2';
  env.NODE_OPTIONS ??= '--max-old-space-size=2048';

  const res = spawnSync('npm', ['run', 'build'], {
    stdio: 'inherit',
    env,
    shell: true,
  });
  if (res.status !== 0) {
    process.exit(res.status ?? 1);
  }
}

const args = new Set(process.argv.slice(2));
const skipBuild = args.has('--skip-build') || args.has('--no-build');
const topN = Number.parseInt((process.env.TOP_N || '30').trim(), 10) || 30;

if (!skipBuild) runBuild();

const nextDir = path.join(process.cwd(), '.next');
if (!fs.existsSync(nextDir)) {
  console.error('Missing .next directory. Run `npm run build` first.');
  process.exit(1);
}

const chunkDir = path.join(nextDir, 'static', 'chunks');
const allFiles = walkFiles(nextDir);
const chunkFiles = walkFiles(chunkDir).filter((f) => {
  const ext = path.extname(f.abs).toLowerCase();
  if (ext === '.map') return false;
  return ext === '.js' || ext === '.css';
});

const byRel = new Map(allFiles.map((f) => [f.rel, f]));

chunkFiles.sort((a, b) => b.size - a.size);
const totalChunksSize = chunkFiles.reduce((acc, f) => acc + f.size, 0);

console.log('\n== Client Chunk Hotspots ==');
console.log(`Chunks scanned: ${chunkFiles.length}`);
console.log(`Total chunk bytes: ${formatBytes(totalChunksSize)}`);
console.log(`Top ${topN} by size:\n`);

for (const f of chunkFiles.slice(0, topN)) {
  console.log(`${formatBytes(f.size).padStart(10)}  ${f.rel.replaceAll('\\', '/')}`);
}

const buildManifest = readJsonIfExists(path.join(nextDir, 'build-manifest.json'));
const appPathRoutesManifest = readJsonIfExists(path.join(nextDir, 'app-path-routes-manifest.json'));

/** @type {{ route: string, bytes: number, files: string[] }[]} */
const routeRows = [];

function pushManifestRoutes(manifest, label) {
  if (!manifest || typeof manifest !== 'object') return;
  const pages = manifest.pages;
  if (!pages || typeof pages !== 'object') return;
  for (const [route, files] of Object.entries(pages)) {
    if (!Array.isArray(files)) continue;
    const bytes = sumSizes(byRel, files);
    routeRows.push({ route: `${route} (${label})`, bytes, files });
  }
}

pushManifestRoutes(buildManifest, 'pages');

function collectAppRouteRows() {
  if (!appPathRoutesManifest || typeof appPathRoutesManifest !== 'object') return;

  for (const [appPath, route] of Object.entries(appPathRoutesManifest)) {
    // We only care about UI pages here (not API routes).
    if (typeof appPath !== 'string' || typeof route !== 'string') continue;
    if (!appPath.endsWith('/page')) continue;

    const relAppDir = appPath.replace(/^\//, '').replaceAll('/', path.sep);
    const pageDir = path.join(nextDir, 'server', 'app', relAppDir);

    const bm = readJsonIfExists(path.join(pageDir, 'build-manifest.json'));
    const rlm = readJsonIfExists(path.join(pageDir, 'react-loadable-manifest.json'));

    /** @type {Set<string>} */
    const files = new Set();

    if (bm && typeof bm === 'object') {
      for (const listName of ['polyfillFiles', 'rootMainFiles', 'lowPriorityFiles', 'ampDevFiles', 'devFiles']) {
        const list = bm[listName];
        if (Array.isArray(list)) {
          for (const f of list) if (typeof f === 'string') files.add(f);
        }
      }
    }

    if (rlm && typeof rlm === 'object') {
      for (const entry of Object.values(rlm)) {
        if (!entry || typeof entry !== 'object') continue;
        const entryFiles = entry.files;
        if (!Array.isArray(entryFiles)) continue;
        for (const f of entryFiles) if (typeof f === 'string') files.add(f);
      }
    }

    const fileList = Array.from(files);
    const bytes = sumSizes(byRel, fileList);
    routeRows.push({ route: `${route} (app)`, bytes, files: fileList });
  }
}

collectAppRouteRows();

if (routeRows.length) {
  routeRows.sort((a, b) => b.bytes - a.bytes);
  console.log('\n== Heaviest Routes (Client Files from Build Manifests) ==\n');
  for (const row of routeRows.slice(0, Math.min(20, routeRows.length))) {
    console.log(`${formatBytes(row.bytes).padStart(10)}  ${row.route}`);
  }
} else {
  console.log('\n== Heaviest Routes ==');
  console.log('No build manifests found to map routes to client files.');
}

console.log('\nTip: run `node scripts/profile-build.mjs --skip-build` to reprint this report without rebuilding.\n');
