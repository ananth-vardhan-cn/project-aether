import fs from "fs/promises";
import { NextResponse } from "next/server";
import {
  getManifestPath,
  resolveTemplateFile,
} from "@/lib/marketplace-storage";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { slug } = await params;
  const url = new URL(request.url);
  const filePath = url.searchParams.get("path");
  if (!filePath) {
    return NextResponse.json(
      { error: "Missing file path." },
      { status: 400 }
    );
  }

  try {
    const rawManifest = await fs.readFile(getManifestPath(slug), "utf-8");
    const manifest = JSON.parse(rawManifest) as {
      files: { path: string; type: "text" | "binary" }[];
    };
    const entry = manifest.files.find((file) => file.path === filePath);
    if (!entry) {
      return NextResponse.json({ error: "File not found." }, { status: 404 });
    }
    if (entry.type === "binary") {
      return NextResponse.json({ binary: true });
    }
  } catch {
    return NextResponse.json({ error: "File not found." }, { status: 404 });
  }

  const resolved = resolveTemplateFile(slug, filePath);
  if (!resolved) {
    return NextResponse.json({ error: "Invalid file path." }, { status: 400 });
  }

  try {
    const content = await fs.readFile(resolved, "utf-8");
    return NextResponse.json({ content });
  } catch {
    return NextResponse.json({ error: "File not found." }, { status: 404 });
  }
}
