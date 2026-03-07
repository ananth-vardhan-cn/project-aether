import { createClient } from "@supabase/supabase-js";

const AETHER_ASSETS_BUCKET = "aether-assets";

function asString(value: unknown) {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

function getSupabaseConfig() {
  const url = asString(process.env.SUPABASE_URL).trim();
  const serviceRoleKey = asString(process.env.SUPABASE_SERVICE_ROLE_KEY).trim();
  if (!url || !serviceRoleKey) {
    throw new Error("Worker misconfigured: missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.");
  }
  return { url, serviceRoleKey };
}

function getSupabaseAdminClient() {
  const { url, serviceRoleKey } = getSupabaseConfig();
  return createClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

export function buildCoverStoragePath(projectId: string, pageSlug: string, sourceSignature: string) {
  const normalizedProjectId = asString(projectId).trim();
  const normalizedPageSlug = asString(pageSlug).trim().toLowerCase() || "home";
  const signaturePrefix = asString(sourceSignature).trim().slice(0, 16) || "cover";
  return `projects/${normalizedProjectId}/thumbnails/${normalizedPageSlug}-${signaturePrefix}.webp`;
}

export async function uploadProjectThumbnail(storagePath: string, bytes: Buffer) {
  const admin = getSupabaseAdminClient();
  const { error } = await admin.storage
    .from(AETHER_ASSETS_BUCKET)
    .upload(storagePath, bytes, {
      upsert: true,
      contentType: "image/webp",
      cacheControl: "3600",
    });
  if (error) {
    throw new Error(error.message || "Failed to upload project thumbnail.");
  }
}

export function getPublicStorageUrl(storagePath: string) {
  const normalizedPath = asString(storagePath).trim().replace(/^\/+/, "");
  if (!normalizedPath) return null;
  const admin = getSupabaseAdminClient();
  const { data } = admin.storage.from(AETHER_ASSETS_BUCKET).getPublicUrl(normalizedPath);
  return asString(data?.publicUrl).trim() || null;
}
