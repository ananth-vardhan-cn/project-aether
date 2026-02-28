import fs from "node:fs";
import path from "node:path";

function loadDotEnv(filePath) {
  try {
    const raw = fs.readFileSync(filePath, "utf8");
    const out = {};
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq === -1) continue;
      const key = trimmed.slice(0, eq).trim();
      let value = trimmed.slice(eq + 1).trim();
      if (
        (value.startsWith("\"") && value.endsWith("\"")) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      out[key] = value;
    }
    return out;
  } catch {
    return {};
  }
}

function asString(value) {
  return typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim();
}

function getEnv(name, fallback = "") {
  return asString(process.env[name] ?? fallback);
}

function resolveConfig() {
  const root = process.cwd();
  const dotEnv = loadDotEnv(path.join(root, ".env"));
  const supabaseUrl =
    getEnv("SUPABASE_URL") ||
    getEnv("NEXT_PUBLIC_SUPABASE_URL") ||
    asString(dotEnv.SUPABASE_URL) ||
    asString(dotEnv.NEXT_PUBLIC_SUPABASE_URL);
  const accessToken =
    getEnv("AETHER_ACCESS_TOKEN") ||
    getEnv("SUPABASE_ACCESS_TOKEN") ||
    asString(dotEnv.AETHER_ACCESS_TOKEN);

  return { supabaseUrl, accessToken };
}

async function postJson(url, accessToken, body) {
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const contentType = (res.headers.get("content-type") || "").toLowerCase();
  const payload = contentType.includes("application/json")
    ? await res.json().catch(() => null)
    : await res.text().catch(() => "");
  return { status: res.status, ok: res.ok, payload };
}

async function main() {
  const { supabaseUrl, accessToken } = resolveConfig();
  if (!supabaseUrl) {
    console.error("Missing SUPABASE URL. Set NEXT_PUBLIC_SUPABASE_URL (or SUPABASE_URL).");
    process.exit(2);
  }
  if (!accessToken) {
    console.error("Missing access token. Set AETHER_ACCESS_TOKEN to a Supabase user JWT access_token.");
    process.exit(2);
  }

  const base = supabaseUrl.replace(/\/+$/, "");
  const studioHealthUrl = `${base}/functions/v1/studio-health`;
  const generateUrl = `${base}/functions/v1/generate-app`;
  const jobUrl = `${base}/functions/v1/generate-app-job`;

  console.log("== Studio health ==");
  {
    const res = await postJson(studioHealthUrl, accessToken, {});
    console.log(JSON.stringify(res, null, 2));
  }

  console.log("\n== generate-app dryRun (gemini flash) ==");
  {
    const res = await postJson(generateUrl, accessToken, {
      prompt: "ping",
      provider: "gemini",
      modelId: "gemini-3-flash-preview",
      dryRun: true,
      taskType: "app_generation",
    });
    console.log(JSON.stringify(res, null, 2));
  }

  console.log("\n== generate-app-job dryRun (queue + status) ==");
  {
    const start = await postJson(jobUrl, accessToken, {
      action: "start",
      request: {
        prompt: "ping",
        provider: "gemini",
        modelId: "gemini-3-flash-preview",
        dryRun: true,
        taskType: "app_generation",
      },
    });
    console.log("start:", JSON.stringify(start, null, 2));

    const jobId = asString(start?.payload?.jobId);
    if (!jobId) return;

    let lastUpdatedAt = "";
    for (let i = 0; i < 30; i += 1) {
      await new Promise((r) => setTimeout(r, 1000));
      const status = await postJson(jobUrl, accessToken, { action: "status", jobId });
      const updatedAt = asString(status?.payload?.updatedAt);
      const updatedChanged = updatedAt && updatedAt !== lastUpdatedAt;
      if (updatedAt) lastUpdatedAt = updatedAt;
      console.log(`status[${i + 1}]:`, JSON.stringify(status, null, 2));
      if (updatedChanged) {
        console.log(`updatedAt changed -> ${updatedAt}`);
      }
      const s = asString(status?.payload?.status).toLowerCase();
      if (s === "completed" || s === "failed" || s === "cancelled") break;
    }
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.stack || err.message : err);
  process.exit(1);
});
