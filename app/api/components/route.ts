import { NextResponse } from "next/server";
import { createComponent, listComponents } from "@/lib/components-storage";
import type { ComponentCategory } from "@/lib/components-types";

export const dynamic = "force-dynamic";

export async function GET() {
  const items = await listComponents();
  return NextResponse.json(
    { items },
    { headers: { "Cache-Control": "no-store" } }
  );
}

function normalizeTagsFromString(value: string) {
  return value
    .split(",")
    .map((t) => t.toLowerCase().trim())
    .filter(Boolean)
    .slice(0, 20);
}

export async function POST(request: Request) {
  const contentType = request.headers.get("content-type") || "";
  const isMultipart = contentType.includes("multipart/form-data");

  try {
    let title = "";
    let description = "";
    let tags: string[] = [];
    let category: ComponentCategory = "other";
    let code = "";
    let premium = false;
    let background: string | undefined = undefined;
    let thumbnail: null | { fileName: string; bytes: Buffer } = null;

    if (isMultipart) {
      const form = await request.formData();
      title = String(form.get("title") || "").trim();
      description = String(form.get("description") || "").trim();
      code = String(form.get("code") || "");
      background = String(form.get("background") || "").trim() || undefined;
      premium = String(form.get("premium") || "") === "true";
      category = (String(form.get("category") || "other") as ComponentCategory) || "other";

      const tagsRaw = form.get("tags");
      if (typeof tagsRaw === "string") tags = normalizeTagsFromString(tagsRaw);
      else tags = [];

      const file = form.get("thumbnail");
      if (file && typeof file === "object" && "arrayBuffer" in file) {
        const f = file as File;
        const bytes = Buffer.from(await f.arrayBuffer());
        if (bytes.length) {
          // Keep the original extension when possible; fall back to png.
          const original = String(f.name || "thumb.png");
          const ext = original.toLowerCase().match(/\.(png|jpe?g|webp|gif)$/)?.[0] || ".png";
          thumbnail = { fileName: `thumb${ext}`, bytes };
        }
      }
      if (!thumbnail) {
        return NextResponse.json({ error: "Thumbnail image is required." }, { status: 400 });
      }
    } else {
      return NextResponse.json(
        { error: "Use multipart/form-data and include a thumbnail image." },
        { status: 415 }
      );
    }

    const created = await createComponent({
      title,
      description,
      tags,
      category,
      code,
      premium,
      background,
      thumbnail,
    });
    return NextResponse.json({ item: created }, { status: 201 });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to create component.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
