import path from "path";
import fs from "fs/promises";
import { NextResponse } from "next/server";
import { resolveTemplateMedia } from "@/lib/marketplace-storage";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const CONTENT_TYPES: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
};

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string; path: string[] }> }
) {
  const { slug, path: mediaPath } = await params;
  const filePath = mediaPath?.join("/") ?? "";
  if (!filePath) {
    return NextResponse.json({ error: "Missing media path." }, { status: 400 });
  }

  const resolved = resolveTemplateMedia(slug, filePath);
  if (!resolved) {
    return NextResponse.json({ error: "Invalid media path." }, { status: 400 });
  }

  const extension = path.extname(resolved).toLowerCase();
  const contentType = CONTENT_TYPES[extension];
  if (!contentType) {
    return NextResponse.json({ error: "Unsupported media type." }, { status: 400 });
  }

  try {
    const file = await fs.readFile(resolved);
    return new NextResponse(file, {
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return NextResponse.json({ error: "Media not found." }, { status: 404 });
  }
}
