#!/usr/bin/env node

import process from "node:process";

const BASE_URL = process.env.AETHER_PERF_BASE_URL || "http://127.0.0.1:4010";
const WARMUP_RUNS = Number(process.env.AETHER_PERF_WARMUPS || 5);
const SAMPLE_RUNS = Number(process.env.AETHER_PERF_SAMPLES || 30);
const PAUSE_MS = Number(process.env.AETHER_PERF_PAUSE_MS || 35);

const TARGETS = [
  {
    name: "marketplace.list",
    method: "GET",
    path: "/api/marketplace?page=1&limit=24&sort=latest&time=all",
  },
  {
    name: "components.list",
    method: "GET",
    path: "/api/components?page=1&limit=30&sort=latest&time=all",
  },
  {
    name: "share.lookup.miss",
    method: "GET",
    path: "/api/share/notrealshareid123",
  },
];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function toNumber(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function percentile(values, p) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.max(0, Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

function average(values) {
  if (!values.length) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function parseServerTiming(header) {
  const entries = {};
  if (!header) return entries;
  for (const rawPart of String(header).split(",")) {
    const part = rawPart.trim();
    if (!part) continue;
    const [nameRaw, ...params] = part.split(";");
    const name = String(nameRaw || "").trim();
    if (!name) continue;
    let durationMs = 0;
    for (const param of params) {
      const trimmed = param.trim();
      if (!trimmed.toLowerCase().startsWith("dur=")) continue;
      durationMs = toNumber(trimmed.slice(4), 0);
      break;
    }
    entries[name] = durationMs;
  }
  return entries;
}

async function runTarget(target) {
  const totalDurations = [];
  const statusCounts = new Map();
  const spanSamples = new Map();

  const totalRuns = WARMUP_RUNS + SAMPLE_RUNS;
  for (let i = 0; i < totalRuns; i += 1) {
    const startedAt = performance.now();
    const response = await fetch(`${BASE_URL}${target.path}`, {
      method: target.method,
      headers: target.headers || {},
      body: target.body,
    });
    await response.text();
    const elapsedMs = performance.now() - startedAt;
    const statusKey = String(response.status);
    statusCounts.set(statusKey, (statusCounts.get(statusKey) || 0) + 1);

    if (i >= WARMUP_RUNS) {
      totalDurations.push(elapsedMs);
      const serverTiming = parseServerTiming(response.headers.get("server-timing"));
      for (const [name, duration] of Object.entries(serverTiming)) {
        if (!spanSamples.has(name)) spanSamples.set(name, []);
        spanSamples.get(name).push(duration);
      }
    }

    if (PAUSE_MS > 0) {
      await sleep(PAUSE_MS);
    }
  }

  const spanStats = [...spanSamples.entries()]
    .map(([name, values]) => ({
      name,
      count: values.length,
      avgMs: average(values),
      p95Ms: percentile(values, 95),
    }))
    .sort((a, b) => b.avgMs - a.avgMs);

  return {
    target: target.name,
    method: target.method,
    path: target.path,
    samples: SAMPLE_RUNS,
    statuses: Object.fromEntries([...statusCounts.entries()].sort((a, b) => a[0].localeCompare(b[0]))),
    totalMs: {
      avg: average(totalDurations),
      p50: percentile(totalDurations, 50),
      p95: percentile(totalDurations, 95),
      max: totalDurations.length ? Math.max(...totalDurations) : 0,
    },
    topSpans: spanStats.slice(0, 6),
  };
}

function round(n) {
  return Number(toNumber(n).toFixed(1));
}

function printSummary(results) {
  console.log(`Base URL: ${BASE_URL}`);
  console.log(`Warmups: ${WARMUP_RUNS} | Samples: ${SAMPLE_RUNS} | Pause: ${PAUSE_MS}ms`);
  console.log("");
  for (const result of results) {
    console.log(`${result.target}  [${result.method} ${result.path}]`);
    console.log(
      `  total avg=${round(result.totalMs.avg)}ms p50=${round(result.totalMs.p50)}ms p95=${round(
        result.totalMs.p95
      )}ms max=${round(result.totalMs.max)}ms`
    );
    console.log(`  status counts: ${JSON.stringify(result.statuses)}`);
    if (!result.topSpans.length) {
      console.log("  top spans: none");
    } else {
      console.log(
        "  top spans: " +
          result.topSpans
            .map((span) => `${span.name} avg=${round(span.avgMs)}ms p95=${round(span.p95Ms)}ms`)
            .join(" | ")
      );
    }
    console.log("");
  }

  const all = [];
  for (const result of results) {
    all.push({
      name: result.target,
      p95: result.totalMs.p95,
      avg: result.totalMs.avg,
    });
  }
  all.sort((a, b) => b.p95 - a.p95);
  console.log("Top endpoints by p95:");
  for (const item of all.slice(0, 3)) {
    console.log(`  ${item.name}: p95=${round(item.p95)}ms avg=${round(item.avg)}ms`);
  }
}

async function main() {
  const results = [];
  for (const target of TARGETS) {
    results.push(await runTarget(target));
  }
  printSummary(results);
  console.log("");
  console.log("JSON:");
  console.log(JSON.stringify(results, null, 2));
}

main().catch((error) => {
  console.error("Latency profiling failed:", error);
  process.exitCode = 1;
});
