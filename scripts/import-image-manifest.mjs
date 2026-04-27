import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { createClient } from "@supabase/supabase-js";

const DEFAULT_MANIFEST =
  "E:\\gpt-images\\tmp\\image-import-manifests\\20260427-121232\\image-import-manifest.json";
const BUCKET = "image-library";
const MAX_TAGS = 20;
const MAX_IMAGES_PER_SET = 12;
const IMPORT_UUID_NAMESPACE = "b74f8ff4-1588-4b31-8a29-2f7edc3a41f0";

function loadDotEnv(fileName) {
  const envPath = path.resolve(process.cwd(), fileName);
  if (!fs.existsSync(envPath)) return;

  const raw = fs.readFileSync(envPath, "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const idx = trimmed.indexOf("=");
    if (idx <= 0) continue;
    const key = trimmed.slice(0, idx).trim();
    const rawValue = trimmed.slice(idx + 1).trim();
    if (!key || Object.prototype.hasOwnProperty.call(process.env, key)) continue;
    const value =
      (rawValue.startsWith('"') && rawValue.endsWith('"')) ||
      (rawValue.startsWith("'") && rawValue.endsWith("'"))
        ? rawValue.slice(1, -1)
        : rawValue;
    process.env[key] = value;
  }
}

function parseArgs(argv) {
  const args = {
    manifest: DEFAULT_MANIFEST,
    apply: false,
    includeReview: false,
    includePartial: false,
    onlyReview: false,
    groupId: "",
    limit: 0,
  };

  for (const raw of argv.slice(2)) {
    if (raw === "--apply") args.apply = true;
    else if (raw === "--include-review") args.includeReview = true;
    else if (raw === "--include-partial") args.includePartial = true;
    else if (raw === "--only-review") args.onlyReview = true;
    else if (raw.startsWith("--manifest=")) args.manifest = raw.slice("--manifest=".length);
    else if (raw.startsWith("--group-id=")) args.groupId = raw.slice("--group-id=".length).trim();
    else if (raw.startsWith("--limit=")) args.limit = Number(raw.slice("--limit=".length));
    else if (raw === "--help" || raw === "-h") {
      printHelp();
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${raw}`);
    }
  }

  args.limit = Number.isFinite(args.limit) ? Math.max(0, Math.trunc(args.limit)) : 0;
  return args;
}

function printHelp() {
  console.log(`Usage:
  node scripts/import-image-manifest.mjs [--manifest=PATH] [--apply] [--include-review] [--include-partial] [--only-review] [--group-id=ID] [--limit=N]

Default behavior is a dry-run of safe groups only:
  needs_review === false && image_count === 4

Examples:
  node scripts/import-image-manifest.mjs
  node scripts/import-image-manifest.mjs --apply
  node scripts/import-image-manifest.mjs --only-review --include-partial
  node scripts/import-image-manifest.mjs --apply --group-id=019dc0be-batch-001
  node scripts/import-image-manifest.mjs --include-review --include-partial --limit=5
`);
}

function requiredEnv(...names) {
  for (const name of names) {
    const value = String(process.env[name] || "").trim();
    if (value) return value;
  }
  throw new Error(`Missing env var: ${names.join(" or ")}`);
}

function asString(value) {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

function uniqueStrings(values) {
  const seen = new Set();
  const out = [];
  for (const value of values) {
    const normalized = asString(value).trim();
    if (!normalized) continue;
    const key = normalized.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(normalized);
  }
  return out;
}

function parseTags(group) {
  const fromArray = Array.isArray(group.tags) ? group.tags : [];
  const fromCsv = asString(group.tags_csv)
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean);
  const category = asString(group.category).trim();
  return uniqueStrings([category, ...fromArray, ...fromCsv]).slice(0, MAX_TAGS);
}

function uuidFromName(name) {
  const namespaceHex = IMPORT_UUID_NAMESPACE.replace(/-/g, "");
  const namespaceBytes = Buffer.from(namespaceHex, "hex");
  const hash = createHash("sha1").update(namespaceBytes).update(String(name)).digest();
  const bytes = Buffer.from(hash.subarray(0, 16));
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function randomUuid() {
  const bytes = randomBytes(16);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function sanitizePathSegment(value, fallback = "item") {
  const normalized = asString(value)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return normalized || fallback;
}

function getExtension(filePath) {
  const ext = path.extname(filePath).toLowerCase().replace(/[^a-z0-9.]/g, "");
  return ext || ".png";
}

function getMimeType(filePath) {
  const ext = getExtension(filePath);
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".webp") return "image/webp";
  if (ext === ".gif") return "image/gif";
  return "image/png";
}

function ratioFromDimensions(width, height) {
  if (!width || !height) return null;
  const diff = Math.abs(width - height);
  if (diff <= Math.max(width, height) * 0.03) return "square";
  return width > height ? "landscape" : "portrait";
}

function readManifest(manifestPath) {
  const resolved = path.resolve(manifestPath);
  const payload = JSON.parse(fs.readFileSync(resolved, "utf8"));
  const groups = Array.isArray(payload.groups) ? payload.groups : [];
  return { resolved, payload, groups };
}

function selectGroups(groups, args) {
  const selected = groups.filter((group) => {
    const groupId = asString(group.group_id).trim();
    const needsReview = Boolean(group.needs_review);
    const imageCount = Number(group.image_count || 0);
    if (args.groupId && groupId !== args.groupId) return false;
    if (args.onlyReview && !needsReview) return false;
    if (!args.onlyReview && !args.includeReview && needsReview) return false;
    if (!args.includePartial && imageCount !== 4) return false;
    return true;
  });
  return args.limit > 0 ? selected.slice(0, args.limit) : selected;
}

function validateGroupFiles(group) {
  const imagePaths = Array.isArray(group.image_paths) ? group.image_paths.map(asString).filter(Boolean) : [];
  const missing = imagePaths.filter((imagePath) => !fs.existsSync(imagePath));
  const tooMany = imagePaths.length > MAX_IMAGES_PER_SET;
  return { imagePaths, missing, tooMany };
}

async function createAdminClient() {
  loadDotEnv(".env.local");
  loadDotEnv(".env");
  const url = requiredEnv("SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL");
  const serviceKey = requiredEnv("SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SERVICE_KEY");
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function isMetadataSchemaMissing(error) {
  const message = asString(error?.message || error).toLowerCase();
  return (
    message.includes("source_group_id") ||
    message.includes("alternate_prompt") ||
    message.includes("import_manifest_path") ||
    message.includes("schema cache")
  );
}

async function hasImportedGroup(admin, groupId, setId, metadataSchemaAvailable) {
  if (metadataSchemaAvailable) {
    const bySource = await admin
      .from("image_library_assets")
      .select("id,set_id,source_group_id")
      .eq("source_group_id", groupId)
      .limit(1);

    if (bySource.error) {
      if (!isMetadataSchemaMissing(bySource.error)) throw bySource.error;
    } else if (Array.isArray(bySource.data) && bySource.data.length > 0) {
      return true;
    }
  }

  const bySet = await admin
    .from("image_library_assets")
    .select("id,set_id")
    .eq("set_id", setId)
    .limit(1);
  if (bySet.error) throw bySet.error;
  return Array.isArray(bySet.data) && bySet.data.length > 0;
}

async function detectImportMetadataSchema(admin) {
  const result = await admin
    .from("image_library_assets")
    .select("id,source_group_id,alternate_prompt,import_manifest_path")
    .limit(1);

  if (result.error && isMetadataSchemaMissing(result.error)) {
    return false;
  }
  if (result.error) throw result.error;
  return true;
}

async function importGroup({ admin, group, imagePaths, manifestPath, metadataSchemaAvailable }) {
  const groupId = asString(group.group_id).trim();
  const setId = uuidFromName(groupId);
  if (await hasImportedGroup(admin, groupId, setId, metadataSchemaAvailable)) {
    return { status: "skipped", reason: "duplicate" };
  }

  const title = asString(group.title).trim() || "Image set";
  const description = asString(group.description).trim() || null;
  const tags = parseTags(group);
  const importedStoragePaths = [];
  const rows = [];

  try {
    for (const [index, imagePath] of imagePaths.entries()) {
      const bytes = fs.readFileSync(imagePath);
      const metadata = await sharp(bytes, { animated: false }).metadata();
      const width = Number.isFinite(metadata.width) ? metadata.width : null;
      const height = Number.isFinite(metadata.height) ? metadata.height : null;
      const imageId = randomUuid();
      const ext = getExtension(imagePath);
      const storagePath = [
        "imports",
        sanitizePathSegment(groupId),
        `${String(index + 1).padStart(2, "0")}-${imageId}${ext}`,
      ].join("/");
      const mimeType = getMimeType(imagePath);

      const upload = await admin.storage.from(BUCKET).upload(storagePath, bytes, {
        cacheControl: "3600",
        upsert: false,
        contentType: mimeType,
      });
      if (upload.error) throw upload.error;
      importedStoragePaths.push(storagePath);

      const row = {
        id: imageId,
        set_id: setId,
        set_title: title,
        set_description: description,
        set_position: index,
        title,
        description,
        tags,
        ratio: ratioFromDimensions(width, height),
        width,
        height,
        original_filename: path.basename(imagePath),
        mime_type: mimeType,
        bytes: bytes.length,
        storage_path: storagePath,
      };

      if (metadataSchemaAvailable) {
        row.source_group_id = groupId;
        row.import_manifest_path = manifestPath;
        row.alternate_prompt = asString(group.alternate_prompt).trim() || null;
        row.source_user_prompt = asString(group.source_user_prompt).trim() || null;
        row.import_confidence = Number.isFinite(Number(group.confidence)) ? Number(group.confidence) : null;
        row.import_needs_review = Boolean(group.needs_review);
        row.import_metadata = {
          thread_id: asString(group.thread_id).trim() || null,
          category: asString(group.category).trim() || null,
          aspect_ratios: asString(group.aspect_ratios).trim() || null,
          source_session: asString(group.source_session).trim() || null,
          first_generated_at: asString(group.first_generated_at).trim() || null,
          last_generated_at: asString(group.last_generated_at).trim() || null,
          local_image_paths: imagePaths,
        };
      }

      rows.push(row);
    }

    const insert = await admin.from("image_library_assets").insert(rows);
    if (insert.error) {
      if (isMetadataSchemaMissing(insert.error)) {
        throw new Error(
          "Image import metadata columns are missing. Run `supabase db push` to apply 20260427073000_image_library_import_metadata.sql, then retry."
        );
      }
      throw insert.error;
    }

    return { status: "imported", setId, imageCount: rows.length };
  } catch (error) {
    if (importedStoragePaths.length) {
      await admin.storage.from(BUCKET).remove(importedStoragePaths).catch(() => null);
    }
    return { status: "failed", reason: error instanceof Error ? error.message : String(error) };
  }
}

async function main() {
  const args = parseArgs(process.argv);
  const { resolved: manifestPath, payload, groups } = readManifest(args.manifest);
  const selectedGroups = selectGroups(groups, args);

  const stats = {
    manifestGroups: Number(payload.group_count || groups.length),
    manifestImages: Number(payload.image_count || 0),
    selectedGroups: selectedGroups.length,
    selectedImages: 0,
    importedGroups: 0,
    importedImages: 0,
    skippedGroups: 0,
    failedGroups: 0,
    missingImages: 0,
    duplicateGroups: 0,
  };

  const prepared = [];
  for (const group of selectedGroups) {
    const groupId = asString(group.group_id).trim();
    const { imagePaths, missing, tooMany } = validateGroupFiles(group);
    stats.selectedImages += imagePaths.length;
    stats.missingImages += missing.length;
    if (!groupId) {
      stats.failedGroups += 1;
      console.warn("FAIL missing group_id");
      continue;
    }
    if (missing.length || tooMany || !imagePaths.length) {
      stats.failedGroups += 1;
      console.warn(
        `FAIL ${groupId}: ${missing.length ? `${missing.length} missing image(s)` : tooMany ? `too many images (${imagePaths.length})` : "no images"}`
      );
      continue;
    }
    prepared.push({ group, imagePaths });
  }

  console.log(
    JSON.stringify(
      {
        mode: args.apply ? "apply" : "dry-run",
        manifest: manifestPath,
        filters: {
          includeReview: args.includeReview,
          includePartial: args.includePartial,
          onlyReview: args.onlyReview,
          groupId: args.groupId || null,
          limit: args.limit || null,
        },
        stats,
      },
      null,
      2
    )
  );

  if (!args.apply) {
    console.log("Dry-run only. Re-run with --apply to upload images and insert rows.");
    return;
  }

  const admin = await createAdminClient();
  const metadataSchemaAvailable = await detectImportMetadataSchema(admin);
  if (!metadataSchemaAvailable) {
    console.warn(
      "Import metadata columns are not deployed yet; continuing with deterministic set_id and group_id-based storage paths. Apply the migration later to store source_group_id, prompt, and review metadata as private columns."
    );
  }
  for (const item of prepared) {
    const groupId = asString(item.group.group_id).trim();
    const result = await importGroup({ admin, ...item, manifestPath, metadataSchemaAvailable });
    if (result.status === "imported") {
      stats.importedGroups += 1;
      stats.importedImages += result.imageCount || 0;
      console.log(`IMPORTED ${groupId}: ${result.imageCount} images -> ${result.setId}`);
    } else if (result.status === "skipped") {
      stats.skippedGroups += 1;
      if (result.reason === "duplicate") stats.duplicateGroups += 1;
      console.log(`SKIPPED ${groupId}: ${result.reason}`);
    } else {
      stats.failedGroups += 1;
      console.warn(`FAILED ${groupId}: ${result.reason}`);
    }
  }

  console.log(JSON.stringify({ finalStats: stats }, null, 2));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
