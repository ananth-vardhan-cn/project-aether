import path from "path";
import { existsSync } from "fs";
import fs from "fs/promises";
import { NextResponse } from "next/server";
import { getComponentBySlug } from "@/lib/components-storage";

export const dynamic = "force-dynamic";

type RouteProps = {
  params: Promise<{ slug: string }>;
};

function contentTypeForFileName(fileName: string) {
  const ext = path.extname(fileName).toLowerCase();
  switch (ext) {
    case ".png":
      return "image/png";
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".webp":
      return "image/webp";
    case ".gif":
      return "image/gif";
    default:
      return "application/octet-stream";
  }
}

export async function GET(_request: Request, { params }: RouteProps) {
  const { slug } = await params;
  const item = await getComponentBySlug(slug);
  if (!item) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }

  const thumbFile = item.thumbnailFile ? String(item.thumbnailFile) : "";
  if (!thumbFile) {
    return NextResponse.json({ error: "No thumbnail." }, { status: 404 });
  }

  const thumbPath = path.join(process.cwd(), ".marketplace", "components", slug, thumbFile);
  if (!existsSync(thumbPath)) {
    return NextResponse.json({ error: "No thumbnail." }, { status: 404 });
  }

  const buf = await fs.readFile(thumbPath);
  return new NextResponse(buf, {
    status: 200,
    headers: {
      "Content-Type": contentTypeForFileName(thumbFile),
      "Cache-Control": "no-store",
    },
  });
}

