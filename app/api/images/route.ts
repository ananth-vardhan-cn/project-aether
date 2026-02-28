import { NextResponse } from "next/server";
import { getSupabaseAdminClient, requireSupabaseUser } from "@/lib/supabase-admin";
import { isAdminEmailServer } from "@/lib/admin-access";
import { randomBytes } from "crypto";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const BUCKET = "image-library";
const MAX_IMAGE_BYTES = 12 * 1024 * 1024;
const MAX_TITLE_CHARS = 120;
const MAX_DESC_CHARS = 500;

function asString(value: unknown) {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

function newUuid() {
  // Node runtime should support crypto.randomUUID, but keep a safe fallback.
  const anyCrypto = crypto as unknown as { randomUUID?: () => string; getRandomValues?: (arr: Uint8Array) => Uint8Array };
  if (typeof anyCrypto?.randomUUID === "function") return anyCrypto.randomUUID();

  const bytes = new Uint8Array(16);
  if (typeof anyCrypto?.getRandomValues === "function") {
    anyCrypto.getRandomValues(bytes);
  } else {
    const buf = randomBytes(16);
    bytes.set(buf);
  }

  // RFC 4122 v4
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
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

function sanitizeExt(fileName: string, fallback = "png") {
  const lastDot = fileName.lastIndexOf(".");
  if (lastDot === -1) return fallback;
  const ext = fileName.slice(lastDot + 1).toLowerCase().replace(/[^a-z0-9]/g, "");
  return ext || fallback;
}

function parseTags(raw: unknown) {
  const s = asString(raw);
  if (!s.trim()) return [];
  return Array.from(
    new Set(
      s
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 20)
    )
  );
}

async function requireAdmin(request: Request) {
  const user = await requireSupabaseUser(request);
  if (!isAdminEmailServer(user.email)) {
    throw new Error("Forbidden.");
  }
  return user;
}

export async function GET(request: Request) {
  try {
    const admin = getSupabaseAdminClient();
    const url = new URL(request.url);
    const limit = Math.min(200, Math.max(1, Number(url.searchParams.get("limit") || "120")));

    const { data, error } = await admin
      .from("image_library_assets")
      .select("id,title,description,tags,ratio,width,height,storage_path,created_at")
      .order("created_at", { ascending: false })
      .limit(limit);

    if (error) throw error;
    const rows = Array.isArray(data) ? (data as Record<string, unknown>[]) : [];

    const items = await Promise.all(
      rows.map(async (row) => {
        const id = asString(row["id"]).trim();
        const storagePath = asString(row["storage_path"]).trim();
        const title = asString(row["title"]).trim();
        const description = asNullableString(row["description"]);
        const tags = Array.isArray(row["tags"]) ? (row["tags"] as unknown[]).map((t) => asString(t)).filter(Boolean) : [];
        const ratio = asNullableString(row["ratio"]);
        const width = typeof row["width"] === "number" ? row["width"] : asNullableInt(row["width"]);
        const height = typeof row["height"] === "number" ? row["height"] : asNullableInt(row["height"]);
        const createdAt = asNullableString(row["created_at"]);

        let signedUrl: string | null = null;
        if (storagePath) {
          const { data: signed, error: signedError } = await admin.storage
            .from(BUCKET)
            .createSignedUrl(storagePath, 60 * 60);
          if (!signedError) {
            signedUrl = asNullableString((signed as Record<string, unknown> | null)?.["signedUrl"]) ?? null;
          }
        }

        return {
          id,
          title,
          description,
          tags,
          ratio,
          width,
          height,
          createdAt,
          url: signedUrl,
        };
      })
    );

    return NextResponse.json({ items });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Request failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireAdmin(request);
    const admin = getSupabaseAdminClient();
    const formData = await request.formData();

    const file = formData.get("file");
    if (!file || !(file instanceof File)) {
      return NextResponse.json({ error: "Missing image file." }, { status: 400 });
    }
    if (!file.type.startsWith("image/")) {
      return NextResponse.json({ error: "File must be an image." }, { status: 400 });
    }
    if (file.size > MAX_IMAGE_BYTES) {
      return NextResponse.json(
        { error: `Image is too large. Max ${Math.round(MAX_IMAGE_BYTES / 1024 / 1024)}MB.` },
        { status: 400 }
      );
    }

    const titleRaw = asString(formData.get("title"));
    const title = titleRaw.trim() || "image";
    if (title.length > MAX_TITLE_CHARS) {
      return NextResponse.json({ error: `Title is too long (max ${MAX_TITLE_CHARS} characters).` }, { status: 400 });
    }

    const description = asNullableString(formData.get("description"));
    if (description && description.length > MAX_DESC_CHARS) {
      return NextResponse.json({ error: `Description is too long (max ${MAX_DESC_CHARS} characters).` }, { status: 400 });
    }

    const ratio = asNullableString(formData.get("ratio"));
    const width = asNullableInt(formData.get("width"));
    const height = asNullableInt(formData.get("height"));
    const tags = parseTags(formData.get("tags"));

    const ext = sanitizeExt(file.name || "", "png");
    const imageId = newUuid();
    const storagePath = `images/${imageId}.${ext}`;
    const bytes = Buffer.from(await file.arrayBuffer());

    const { error: uploadError } = await admin.storage.from(BUCKET).upload(storagePath, bytes, {
      cacheControl: "3600",
      upsert: false,
      contentType: file.type || undefined,
    });
    if (uploadError) throw uploadError;

    const { data: inserted, error: insertError } = await admin
      .from("image_library_assets")
      .insert({
        id: imageId,
        created_by: user.id,
        title,
        description,
        tags,
        ratio,
        width,
        height,
        original_filename: file.name || null,
        mime_type: file.type || null,
        bytes: file.size,
        storage_path: storagePath,
      })
      .select("id,title,description,tags,ratio,width,height,storage_path,created_at")
      .single();

    if (insertError) throw insertError;

    const row = inserted as Record<string, unknown>;
    const { data: signed, error: signedError } = await admin.storage
      .from(BUCKET)
      .createSignedUrl(asString(row["storage_path"]).trim(), 60 * 60);
    if (signedError) throw signedError;

    return NextResponse.json({
      id: asString(row["id"]).trim(),
      title: asString(row["title"]).trim(),
      description: asNullableString(row["description"]),
      tags: Array.isArray(row["tags"]) ? (row["tags"] as unknown[]).map((t) => asString(t)).filter(Boolean) : [],
      ratio: asNullableString(row["ratio"]),
      width: typeof row["width"] === "number" ? row["width"] : asNullableInt(row["width"]),
      height: typeof row["height"] === "number" ? row["height"] : asNullableInt(row["height"]),
      createdAt: asNullableString(row["created_at"]),
      url: asNullableString((signed as Record<string, unknown> | null)?.["signedUrl"]),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Upload failed.";
    const lowered = message.toLowerCase();
    const status = lowered.includes("unauthorized") ? 401 : lowered.includes("forbidden") ? 403 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
