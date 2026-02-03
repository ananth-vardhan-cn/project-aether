import fs from "fs/promises";
import { NextResponse } from "next/server";
import { getManifestPath } from "@/lib/marketplace-storage";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { slug } = await params;
  try {
    const raw = await fs.readFile(getManifestPath(slug), "utf-8");
    const manifest = JSON.parse(raw);
    return NextResponse.json(manifest);
  } catch {
    return NextResponse.json(
      { error: "Manifest not found." },
      { status: 404 }
    );
  }
}
