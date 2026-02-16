import { NextResponse } from "next/server";
import { getSupabaseAdminClient, requireSupabaseUser } from "@/lib/supabase-admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const AVATAR_BUCKET = "aether-assets";
const MAX_AVATAR_BYTES = 8 * 1024 * 1024;
const MAX_FULL_NAME_CHARS = 120;
const MAX_BIO_CHARS = 500;
const MAX_WEBSITE_CHARS = 240;
const MAX_LOCATION_CHARS = 120;

function sanitizeExt(fileName: string, fallback = "png") {
  const lastDot = fileName.lastIndexOf(".");
  if (lastDot === -1) return fallback;
  const ext = fileName.slice(lastDot + 1).toLowerCase().replace(/[^a-z0-9]/g, "");
  return ext || fallback;
}

function asOptionalString(value: unknown) {
  const next = typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim();
  return next || null;
}

function normalizeWebsite(value: string | null) {
  const raw = String(value || "").trim();
  if (!raw) return null;
  const withProtocol = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  let parsed: URL;
  try {
    parsed = new URL(withProtocol);
  } catch {
    throw new Error("Website URL is invalid.");
  }
  if (!/^https?:$/i.test(parsed.protocol)) {
    throw new Error("Website URL must use http or https.");
  }
  return parsed.toString();
}

export async function PATCH(request: Request) {
  try {
    const user = await requireSupabaseUser(request);
    const formData = await request.formData();
    const admin = getSupabaseAdminClient();

    const updates: Record<string, unknown> = {};
    const fullNameRaw = formData.get("full_name");
    if (typeof fullNameRaw === "string") {
      const normalized = asOptionalString(fullNameRaw);
      if (normalized && normalized.length > MAX_FULL_NAME_CHARS) {
        return NextResponse.json({ error: `Full name is too long (max ${MAX_FULL_NAME_CHARS} characters).` }, { status: 400 });
      }
      updates.full_name = normalized;
    }
    const bioRaw = formData.get("bio");
    if (typeof bioRaw === "string") {
      const normalized = asOptionalString(bioRaw);
      if (normalized && normalized.length > MAX_BIO_CHARS) {
        return NextResponse.json({ error: `Bio is too long (max ${MAX_BIO_CHARS} characters).` }, { status: 400 });
      }
      updates.bio = normalized;
    }
    const websiteRaw = formData.get("website");
    if (typeof websiteRaw === "string") {
      const normalized = asOptionalString(websiteRaw);
      if (normalized && normalized.length > MAX_WEBSITE_CHARS) {
        return NextResponse.json({ error: `Website is too long (max ${MAX_WEBSITE_CHARS} characters).` }, { status: 400 });
      }
      updates.website = normalizeWebsite(normalized);
    }
    const locationRaw = formData.get("location");
    if (typeof locationRaw === "string") {
      const normalized = asOptionalString(locationRaw);
      if (normalized && normalized.length > MAX_LOCATION_CHARS) {
        return NextResponse.json({ error: `Location is too long (max ${MAX_LOCATION_CHARS} characters).` }, { status: 400 });
      }
      updates.location = normalized;
    }

    const avatar = formData.get("avatar");
    if (avatar && avatar instanceof File) {
      if (!avatar.type.startsWith("image/")) {
        return NextResponse.json({ error: "Avatar must be an image." }, { status: 400 });
      }
      if (avatar.size > MAX_AVATAR_BYTES) {
        return NextResponse.json(
          { error: `Avatar is too large. Max ${Math.round(MAX_AVATAR_BYTES / 1024 / 1024)}MB.` },
          { status: 400 }
        );
      }

      const ext = sanitizeExt(avatar.name || "", "png");
      const objectId =
        typeof crypto?.randomUUID === "function"
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
      const objectPath = `avatars/${user.id}/${objectId}.${ext}`;
      const bytes = Buffer.from(await avatar.arrayBuffer());

      const { error: uploadError } = await admin.storage.from(AVATAR_BUCKET).upload(objectPath, bytes, {
        cacheControl: "3600",
        upsert: false,
        contentType: avatar.type || undefined,
      });
      if (uploadError) {
        throw uploadError;
      }

      const { data: publicData } = admin.storage.from(AVATAR_BUCKET).getPublicUrl(objectPath);
      const avatarUrl = String(publicData?.publicUrl || "").trim();
      if (!avatarUrl) {
        throw new Error("Failed to create avatar URL.");
      }
      updates.avatar_url = avatarUrl;
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json({ error: "No profile changes to save." }, { status: 400 });
    }

    const { data, error } = await admin
      .from("profiles")
      .update(updates)
      .eq("id", user.id)
      .select("full_name,avatar_url,bio,website,location")
      .maybeSingle();

    if (error) throw error;

    return NextResponse.json({
      profile: {
        fullName: String((data as Record<string, unknown> | null)?.["full_name"] || ""),
        avatarUrl: String((data as Record<string, unknown> | null)?.["avatar_url"] || ""),
        bio: String((data as Record<string, unknown> | null)?.["bio"] || ""),
        website: String((data as Record<string, unknown> | null)?.["website"] || ""),
        location: String((data as Record<string, unknown> | null)?.["location"] || ""),
      },
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to update profile.";
    const unauthorized = message.toLowerCase().includes("unauthorized");
    return NextResponse.json(
      { error: unauthorized ? "Unauthorized." : "Failed to update profile." },
      { status: unauthorized ? 401 : 400 }
    );
  }
}
