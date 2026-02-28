import sharp from "sharp";
import { createClient } from "@supabase/supabase-js";
import fs from "node:fs";
import path from "node:path";

function loadDotEnv() {
  const envPath = path.resolve(process.cwd(), ".env");
  if (!fs.existsSync(envPath)) return;
  const raw = fs.readFileSync(envPath, "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const idx = trimmed.indexOf("=");
    if (idx <= 0) continue;
    const key = trimmed.slice(0, idx).trim();
    const valueRaw = trimmed.slice(idx + 1).trim();
    if (!key || Object.prototype.hasOwnProperty.call(process.env, key)) continue;
    const unquoted =
      (valueRaw.startsWith('"') && valueRaw.endsWith('"')) ||
      (valueRaw.startsWith("'") && valueRaw.endsWith("'"))
        ? valueRaw.slice(1, -1)
        : valueRaw;
    process.env[key] = unquoted;
  }
}

function parseArgs(argv) {
  const args = {
    apply: false,
    only: "all", // all | marketplace | components
    batchSize: 50,
    limit: 0,
    concurrency: 3,
    publicOnly: true,
    regen: false,
  };

  for (const raw of argv.slice(2)) {
    if (raw === "--apply") args.apply = true;
    else if (raw.startsWith("--only=")) args.only = raw.slice("--only=".length);
    else if (raw.startsWith("--batch-size=")) args.batchSize = Number(raw.slice("--batch-size=".length));
    else if (raw.startsWith("--limit=")) args.limit = Number(raw.slice("--limit=".length));
    else if (raw.startsWith("--concurrency=")) args.concurrency = Number(raw.slice("--concurrency=".length));
    else if (raw === "--include-private") args.publicOnly = false;
    else if (raw === "--regen") args.regen = true;
  }

  if (!["all", "marketplace", "components"].includes(args.only)) {
    throw new Error(`Invalid --only value: ${args.only}`);
  }

  args.batchSize = Number.isFinite(args.batchSize) ? Math.max(1, Math.min(200, args.batchSize)) : 50;
  args.limit = Number.isFinite(args.limit) ? Math.max(0, Math.floor(args.limit)) : 0;
  args.concurrency = Number.isFinite(args.concurrency) ? Math.max(1, Math.min(8, Math.floor(args.concurrency))) : 3;

  return args;
}

function requiredEnv(...names) {
  for (const name of names) {
    const value = String(process.env[name] || "").trim();
    if (value) return value;
  }
  throw new Error(`Missing env var: ${names.join(" or ")}`);
}

function isThumbPath(pathValue) {
  const s = String(pathValue || "").trim().toLowerCase();
  return s.endsWith("_600w.webp") || s.endsWith("thumb_600w.webp") || s.endsWith("cover_600w.webp");
}

async function readAllBytes(blob) {
  const ab = await blob.arrayBuffer();
  return Buffer.from(ab);
}

async function encodeCardThumbWebp(bytes) {
  return sharp(bytes, { animated: false })
    .rotate()
    .resize({ width: 600, height: 375, fit: "cover" })
    .webp({ quality: 78 })
    .toBuffer();
}

async function encodeMarketplaceCardThumbWebp(bytes) {
  return sharp(bytes, { animated: false })
    .rotate()
    .resize({
      width: 600,
      height: 375,
      fit: "contain",
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .webp({ quality: 78 })
    .toBuffer();
}

async function mapPool(items, limit, mapper) {
  const results = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const idx = next++;
      if (idx >= items.length) return;
      results[idx] = await mapper(items[idx], idx);
    }
  });
  await Promise.all(workers);
  return results;
}

async function backfillMarketplace({ supabase, apply, batchSize, limit, concurrency, publicOnly, regen }) {
  let offset = 0;
  let seen = 0;
  let needs = 0;
  let updated = 0;
  let wouldUpdate = 0;
  let failed = 0;

  for (;;) {
    const query = supabase
      .from("marketplace_templates")
      .select("slug,is_public,cover_path,cover_original_path,screenshot_paths,screenshot_original_paths")
      .order("updated_at", { ascending: false })
      .range(offset, offset + batchSize - 1);

    if (publicOnly) query.eq("is_public", true);

    const { data, error } = await query;
    if (error) throw error;

    const rows = Array.isArray(data) ? data : [];
    if (!rows.length) break;

    const tasks = [];
    for (const row of rows) {
      if (limit && seen >= limit) break;
      seen += 1;

      const slug = String(row.slug || "").trim();
      const coverPath = String(row.cover_path || "").trim();
      if (!slug || !coverPath) continue;

      const screenshots = Array.isArray(row.screenshot_paths) ? row.screenshot_paths.map(String) : [];
      const allPaths = [coverPath, ...screenshots].filter(Boolean);
      const alreadyOptimized = allPaths.every((p) => isThumbPath(p));
      if (alreadyOptimized && !regen) continue;

      needs += 1;
      tasks.push(async () => {
        const coverOriginalPath =
          String(row.cover_original_path || "").trim() || coverPath;
        const coverThumbPath = `templates/${slug}/media/cover_600w.webp`;

        const screenshotOriginalPaths = Array.isArray(row.screenshot_original_paths)
          ? row.screenshot_original_paths.map(String)
          : [];
        const nextScreenshotPaths = [];
        const nextScreenshotOriginalPaths = [];

        try {
          if (apply) {
            const { data: coverBlob, error: coverDlErr } = await supabase.storage
              .from("marketplace")
              .download(coverOriginalPath);
            if (coverDlErr || !coverBlob) throw coverDlErr || new Error("Cover download failed.");
            const coverBytes = await readAllBytes(coverBlob);
            const coverThumbBytes = await encodeMarketplaceCardThumbWebp(coverBytes);
            const { error: coverUpErr } = await supabase.storage
              .from("marketplace")
              .upload(coverThumbPath, coverThumbBytes, {
                upsert: true,
                contentType: "image/webp",
                cacheControl: "3600",
              });
            if (coverUpErr) throw coverUpErr;

            for (let i = 0; i < screenshots.length; i++) {
              const orig = String(screenshotOriginalPaths[i] || screenshots[i] || "").trim();
              if (!orig) continue;
              const thumb = `templates/${slug}/media/shot-${i + 1}_600w.webp`;

              const { data: blob, error: dlErr } = await supabase.storage
                .from("marketplace")
                .download(orig);
              if (dlErr || !blob) {
                nextScreenshotOriginalPaths.push(orig);
                nextScreenshotPaths.push(orig);
                continue;
              }
              const bytes = await readAllBytes(blob);
              const thumbBytes = await encodeMarketplaceCardThumbWebp(bytes);
              const { error: upErr } = await supabase.storage
                .from("marketplace")
                .upload(thumb, thumbBytes, {
                  upsert: true,
                  contentType: "image/webp",
                  cacheControl: "3600",
                });
              if (upErr) {
                nextScreenshotOriginalPaths.push(orig);
                nextScreenshotPaths.push(orig);
                continue;
              }
              nextScreenshotOriginalPaths.push(orig);
              nextScreenshotPaths.push(thumb);
            }

            const update = {
              cover_path: coverThumbPath,
              cover_original_path: coverOriginalPath,
              screenshot_paths: nextScreenshotPaths,
              screenshot_original_paths: nextScreenshotOriginalPaths,
            };

            const { error: updateErr } = await supabase
              .from("marketplace_templates")
              .update(update)
              .eq("slug", slug);
            if (updateErr) throw updateErr;
            updated += 1;
          } else {
            wouldUpdate += 1;
          }
        } catch (err) {
          failed += 1;
          const msg = err instanceof Error ? err.message : String(err || "");
          console.error(`[marketplace] failed slug=${slug}: ${msg}`);
        }
      });
    }

    if (tasks.length) {
      await mapPool(tasks, concurrency, (task) => task());
    }

    offset += rows.length;
    if (limit && seen >= limit) break;
  }

  return { seen, needs, updated, wouldUpdate, failed };
}

async function backfillComponents({ supabase, apply, batchSize, limit, concurrency, publicOnly }) {
  let offset = 0;
  let seen = 0;
  let needs = 0;
  let updated = 0;
  let wouldUpdate = 0;
  let failed = 0;

  for (;;) {
    const query = supabase
      .from("components_library")
      .select("slug,is_public,thumbnail_path")
      .order("updated_at", { ascending: false })
      .range(offset, offset + batchSize - 1);
    if (publicOnly) query.eq("is_public", true);

    const { data, error } = await query;
    if (error) throw error;
    const rows = Array.isArray(data) ? data : [];
    if (!rows.length) break;

    const tasks = [];
    for (const row of rows) {
      if (limit && seen >= limit) break;
      seen += 1;

      const slug = String(row.slug || "").trim();
      const thumbPath = String(row.thumbnail_path || "").trim();
      if (!slug || !thumbPath) continue;
      if (isThumbPath(thumbPath)) continue;

      needs += 1;
      tasks.push(async () => {
        const nextThumbPath = `components/${slug}/thumb_600w.webp`;
        try {
          if (apply) {
            const { data: blob, error: dlErr } = await supabase.storage
              .from("components")
              .download(thumbPath);
            if (dlErr || !blob) throw dlErr || new Error("Thumbnail download failed.");
            const bytes = await readAllBytes(blob);
            const webp = await encodeCardThumbWebp(bytes);
            const { error: upErr } = await supabase.storage
              .from("components")
              .upload(nextThumbPath, webp, {
                upsert: true,
                contentType: "image/webp",
                cacheControl: "3600",
              });
            if (upErr) throw upErr;

            const { error: updateErr } = await supabase
              .from("components_library")
              .update({ thumbnail_path: nextThumbPath })
              .eq("slug", slug);
            if (updateErr) throw updateErr;
            updated += 1;
          } else {
            wouldUpdate += 1;
          }
        } catch (err) {
          failed += 1;
          const msg = err instanceof Error ? err.message : String(err || "");
          console.error(`[components] failed slug=${slug}: ${msg}`);
        }
      });
    }

    if (tasks.length) {
      await mapPool(tasks, concurrency, (task) => task());
    }

    offset += rows.length;
    if (limit && seen >= limit) break;
  }

  return { seen, needs, updated, wouldUpdate, failed };
}

async function main() {
  loadDotEnv();
  const args = parseArgs(process.argv);
  const url = requiredEnv("SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL");
  const key = requiredEnv("SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SERVICE_KEY");
  const supabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  if (!args.apply) {
    console.log("Dry run mode (no writes). Use --apply to perform updates.\n");
  }

  const results = {};
  if (args.only === "all" || args.only === "marketplace") {
    console.log("[marketplace] scanning...");
    results.marketplace = await backfillMarketplace({ supabase, ...args });
    console.log("[marketplace] done:", results.marketplace);
  }
  if (args.only === "all" || args.only === "components") {
    console.log("\n[components] scanning...");
    results.components = await backfillComponents({ supabase, ...args });
    console.log("[components] done:", results.components);
  }
}

main().catch((err) => {
  const msg = err instanceof Error ? err.message : String(err || "");
  console.error(msg);
  process.exitCode = 1;
});
