import { NextResponse } from "next/server";
import { getSupabaseAdminClient, requireSupabaseUser } from "@/lib/supabase-admin";
import { isAdminEmailServer } from "@/lib/admin-access";
import { IMAGE_LIBRARY_MAX_LIMIT, listImageLibraryAssets } from "@/lib/images-library";
import { randomBytes } from "crypto";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const BUCKET = "image-library";
const MAX_IMAGE_BYTES = 12 * 1024 * 1024;
const MAX_IMAGES_PER_SET = 12;
const MAX_TITLE_CHARS = 120;
const MAX_DESC_CHARS = 500;

function asString(value: unknown) {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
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

function isImageSetSchemaMissing(message: string) {
  return (
    message.includes("set_id") ||
    message.includes("set_title") ||
    message.includes("set_description") ||
    message.includes("set_position") ||
    message.includes("image_library_sets") ||
    message.includes("schema cache")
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
    const url = new URL(request.url);
    const limit = Math.min(
      IMAGE_LIBRARY_MAX_LIMIT,
      Math.max(1, Number(url.searchParams.get("limit") || "120"))
    );
    const page = Math.max(1, Number(url.searchParams.get("page") || "1"));
    const id = asString(url.searchParams.get("id")).trim();

    const result = await listImageLibraryAssets({ page, limit, id });
    return NextResponse.json(result);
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

    const fileValues = formData.getAll("files").filter((value): value is File => value instanceof File);
    const singleFile = formData.get("file");
    const files = fileValues.length
      ? fileValues
      : singleFile instanceof File
        ? [singleFile]
        : [];

    if (!files.length) {
      return NextResponse.json({ error: "Missing image file." }, { status: 400 });
    }
    if (files.length > MAX_IMAGES_PER_SET) {
      return NextResponse.json(
        { error: `Upload up to ${MAX_IMAGES_PER_SET} variants per image set.` },
        { status: 400 }
      );
    }

    for (const file of files) {
      if (!file.type.startsWith("image/")) {
        return NextResponse.json({ error: "Every file must be an image." }, { status: 400 });
      }
      if (file.size > MAX_IMAGE_BYTES) {
        return NextResponse.json(
          { error: `Image is too large. Max ${Math.round(MAX_IMAGE_BYTES / 1024 / 1024)}MB.` },
          { status: 400 }
        );
      }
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

    const setId = newUuid();
    const rows = [];
    for (const [index, file] of files.entries()) {
      const ext = sanitizeExt(file.name || "", "png");
      const imageId = newUuid();
      const storagePath = `images/${setId}/${imageId}.${ext}`;
      const bytes = Buffer.from(await file.arrayBuffer());

      const { error: uploadError } = await admin.storage.from(BUCKET).upload(storagePath, bytes, {
        cacheControl: "3600",
        upsert: false,
        contentType: file.type || undefined,
      });
      if (uploadError) throw uploadError;

      const fileRatio = asNullableString(formData.get(`ratio_${index}`)) || ratio;
      const fileWidth = asNullableInt(formData.get(`width_${index}`)) ?? width;
      const fileHeight = asNullableInt(formData.get(`height_${index}`)) ?? height;

      rows.push({
        id: imageId,
        set_id: setId,
        set_title: title,
        set_description: description,
        set_position: index,
        created_by: user.id,
        title,
        description,
        tags,
        ratio: fileRatio,
        width: fileWidth,
        height: fileHeight,
        original_filename: file.name || null,
        mime_type: file.type || null,
        bytes: file.size,
        storage_path: storagePath,
      });
    }

    const { error: insertError } = await admin
      .from("image_library_assets")
      .insert(rows);

    if (insertError) throw insertError;

    const created = await listImageLibraryAssets({ id: setId, limit: 1 });
    return NextResponse.json(created.items[0] ?? null);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Upload failed.";
    const lowered = message.toLowerCase();
    if (isImageSetSchemaMissing(lowered)) {
      return NextResponse.json(
        {
          error:
            "Image set uploads need the latest Supabase migration. Apply migrations, then refresh the Supabase schema cache.",
        },
        { status: 409 }
      );
    }
    const status = lowered.includes("unauthorized") ? 401 : lowered.includes("forbidden") ? 403 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}

export async function DELETE(request: Request) {
  try {
    await requireAdmin(request);
    const admin = getSupabaseAdminClient();
    const url = new URL(request.url);
    const id = asString(url.searchParams.get("id")).trim();
    const variantId = asString(url.searchParams.get("variantId")).trim();

    if (variantId) {
      if (!isUuid(variantId)) {
        return NextResponse.json({ error: "Image variant id is required." }, { status: 400 });
      }

      const { data: variantRows, error: variantError } = await admin
        .from("image_library_assets")
        .select("id,set_id,storage_path")
        .eq("id", variantId)
        .limit(1);
      if (variantError) throw variantError;

      const variantRow = Array.isArray(variantRows)
        ? (variantRows[0] as Record<string, unknown> | undefined)
        : undefined;
      const targetSetId = asString(variantRow?.["set_id"]).trim();
      const storagePath = asString(variantRow?.["storage_path"]).trim();

      if (!variantRow || !targetSetId) {
        return NextResponse.json({ error: "Image variant not found." }, { status: 404 });
      }

      const { data: setRows, error: setRowsError } = await admin
        .from("image_library_assets")
        .select("id")
        .eq("set_id", targetSetId);
      if (setRowsError) throw setRowsError;
      const variantCount = Array.isArray(setRows) ? setRows.length : 0;
      if (variantCount <= 1) {
        return NextResponse.json(
          { error: "Cannot remove the only image in a set. Delete the image set instead." },
          { status: 400 }
        );
      }

      const { error: deleteError } = await admin
        .from("image_library_assets")
        .delete()
        .eq("id", variantId);
      if (deleteError) throw deleteError;

      let storageError: string | null = null;
      if (storagePath) {
        const { error } = await admin.storage.from(BUCKET).remove([storagePath]);
        storageError = error?.message || null;
      }

      return NextResponse.json({
        ok: true,
        deletedCount: 1,
        deletedVariantId: variantId,
        setId: targetSetId,
        storageError,
      });
    }

    if (!id || !isUuid(id)) {
      return NextResponse.json({ error: "Image set id is required." }, { status: 400 });
    }

    const { data: matchedRows, error: matchError } = await admin
      .from("image_library_assets")
      .select("id,set_id,storage_path")
      .or(`id.eq.${id},set_id.eq.${id}`);
    if (matchError) throw matchError;

    const firstRow = Array.isArray(matchedRows) ? (matchedRows[0] as Record<string, unknown> | undefined) : undefined;
    const targetSetId = asString(firstRow?.["set_id"]).trim() || id;

    if (!firstRow || !targetSetId) {
      return NextResponse.json({ error: "Image set not found." }, { status: 404 });
    }

    const { data: setRows, error: setRowsError } = await admin
      .from("image_library_assets")
      .select("id,storage_path")
      .eq("set_id", targetSetId);
    if (setRowsError) throw setRowsError;

    const rows = Array.isArray(setRows) && setRows.length
      ? (setRows as Record<string, unknown>[])
      : (matchedRows as Record<string, unknown>[]);
    const storagePaths = rows
      .map((row) => asString(row["storage_path"]).trim())
      .filter(Boolean);

    const { error: deleteError } = await admin
      .from("image_library_assets")
      .delete()
      .eq("set_id", targetSetId);
    if (deleteError) throw deleteError;

    let storageError: string | null = null;
    if (storagePaths.length) {
      const { error } = await admin.storage.from(BUCKET).remove(storagePaths);
      storageError = error?.message || null;
    }

    return NextResponse.json({
      ok: true,
      deletedCount: rows.length,
      storageError,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Delete failed.";
    const lowered = message.toLowerCase();
    const status = lowered.includes("unauthorized") ? 401 : lowered.includes("forbidden") ? 403 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
