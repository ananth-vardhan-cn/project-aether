import "server-only";

import { getSupabaseAdminClient } from "@/lib/supabase-admin";
import type { ImageRatio } from "@/lib/images-data";

const BUCKET = "image-library";
const SIGNED_URL_TTL_SECONDS = 60 * 60;

export const IMAGE_LIBRARY_DEFAULT_LIMIT = 48;
export const IMAGE_LIBRARY_MAX_LIMIT = 200;

type ImageLibraryRow = Record<string, unknown>;

export type ImageLibraryAsset = {
  id: string;
  title: string;
  description?: string | null;
  tags?: string[];
  ratio?: ImageRatio | null;
  width?: number | null;
  height?: number | null;
  createdAt?: string | null;
  url?: string | null;
};

export type ImageLibraryPage = {
  items: ImageLibraryAsset[];
  page: number;
  limit: number;
  hasMore: boolean;
};

function asString(value: unknown) {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

function asNullableString(value: unknown) {
  const s = asString(value).trim();
  return s ? s : null;
}

function asNullableInt(value: unknown) {
  const s = asString(value).trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? Math.trunc(n) : null;
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function normalizeImageLibraryRow(
  row: ImageLibraryRow,
  urlByStoragePath: Map<string, string | null>
): ImageLibraryAsset {
  const storagePath = asString(row["storage_path"]).trim();
  return {
    id: asString(row["id"]).trim(),
    title: asString(row["title"]).trim(),
    description: asNullableString(row["description"]),
    tags: Array.isArray(row["tags"])
      ? (row["tags"] as unknown[]).map((t) => asString(t)).filter(Boolean)
      : [],
    ratio: asNullableString(row["ratio"]) as ImageRatio | null,
    width:
      typeof row["width"] === "number"
        ? row["width"]
        : asNullableInt(row["width"]),
    height:
      typeof row["height"] === "number"
        ? row["height"]
        : asNullableInt(row["height"]),
    createdAt: asNullableString(row["created_at"]),
    url: storagePath ? urlByStoragePath.get(storagePath) ?? null : null,
  };
}

async function signStoragePaths(storagePaths: string[]) {
  const admin = getSupabaseAdminClient();
  const signedByPath = new Map<string, string | null>();
  const uniquePaths = Array.from(new Set(storagePaths.filter(Boolean)));
  if (!uniquePaths.length) return signedByPath;

  const bucket = admin.storage.from(BUCKET) as {
    createSignedUrls?: (paths: string[], expiresIn: number) => Promise<{
      data?: Array<Record<string, unknown> | null> | null;
      error?: { message?: string } | null;
    }>;
    createSignedUrl: (path: string, expiresIn: number) => Promise<{
      data?: Record<string, unknown> | null;
      error?: { message?: string } | null;
    }>;
  };

  if (typeof bucket.createSignedUrls === "function") {
    const { data, error } = await bucket.createSignedUrls(
      uniquePaths,
      SIGNED_URL_TTL_SECONDS
    );
    if (!error && Array.isArray(data)) {
      uniquePaths.forEach((path, index) => {
        signedByPath.set(path, asNullableString(data[index]?.["signedUrl"]));
      });
      return signedByPath;
    }
  }

  await Promise.all(
    uniquePaths.map(async (path) => {
      const { data, error } = await bucket.createSignedUrl(
        path,
        SIGNED_URL_TTL_SECONDS
      );
      signedByPath.set(path, error ? null : asNullableString(data?.["signedUrl"]));
    })
  );
  return signedByPath;
}

export async function listImageLibraryAssets({
  page = 1,
  limit = IMAGE_LIBRARY_DEFAULT_LIMIT,
  id,
}: {
  page?: number;
  limit?: number;
  id?: string | null;
} = {}): Promise<ImageLibraryPage> {
  const normalizedId = asString(id).trim();
  const normalizedPage = Math.max(1, Math.trunc(page || 1));
  const normalizedLimit = Math.min(
    IMAGE_LIBRARY_MAX_LIMIT,
    Math.max(1, Math.trunc(limit || IMAGE_LIBRARY_DEFAULT_LIMIT))
  );

  if (normalizedId && !isUuid(normalizedId)) {
    return {
      items: [],
      page: 1,
      limit: 1,
      hasMore: false,
    };
  }

  const admin = getSupabaseAdminClient();

  let rows: ImageLibraryRow[] = [];
  let hasMore = false;

  if (normalizedId) {
    const { data, error } = await admin
      .from("image_library_assets")
      .select("id,title,description,tags,ratio,width,height,storage_path,created_at")
      .eq("id", normalizedId)
      .limit(1);
    if (error) throw error;
    rows = Array.isArray(data) ? (data as ImageLibraryRow[]) : [];
  } else {
    const offset = (normalizedPage - 1) * normalizedLimit;
    const { data, error } = await admin
      .from("image_library_assets")
      .select("id,title,description,tags,ratio,width,height,storage_path,created_at")
      .order("created_at", { ascending: false })
      .range(offset, offset + normalizedLimit);
    if (error) throw error;
    const rawRows = Array.isArray(data) ? (data as ImageLibraryRow[]) : [];
    hasMore = rawRows.length > normalizedLimit;
    rows = hasMore ? rawRows.slice(0, normalizedLimit) : rawRows;
  }

  const signedByPath = await signStoragePaths(
    rows.map((row) => asString(row["storage_path"]).trim()).filter(Boolean)
  );

  return {
    items: rows.map((row) => normalizeImageLibraryRow(row, signedByPath)),
    page: normalizedId ? 1 : normalizedPage,
    limit: normalizedId ? 1 : normalizedLimit,
    hasMore: normalizedId ? false : hasMore,
  };
}

export async function getImageLibraryAssetById(id: string) {
  const page = await listImageLibraryAssets({ id, limit: 1 });
  return page.items[0] ?? null;
}
