import fs from "fs/promises";
import { NextResponse } from "next/server";
import {
  getManifestPath,
  resolveTemplateFile,
} from "@/lib/marketplace-storage";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { slug } = await params;
  try {
    const rawManifest = await fs.readFile(getManifestPath(slug), "utf-8");
    const manifest = JSON.parse(rawManifest) as { entryPath?: string };
    if (!manifest.entryPath) {
      return NextResponse.json(
        { error: "Preview entry not found." },
        { status: 404 }
      );
    }
    if (!manifest.entryPath.toLowerCase().endsWith(".html")) {
      return NextResponse.json(
        { error: "Preview supports self-contained HTML only." },
        { status: 400 }
      );
    }
    const entryFile = resolveTemplateFile(slug, manifest.entryPath);
    if (!entryFile) {
      return NextResponse.json(
        { error: "Invalid entry path." },
        { status: 400 }
      );
    }
    const html = await fs.readFile(entryFile, "utf-8");
    const baseHref = `/api/marketplace/${slug}/asset/`;
    const withBase = injectBaseHref(html, baseHref);
    return new NextResponse(withBase, {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Preview not available." },
      { status: 404 }
    );
  }
}

function injectBaseHref(html: string, baseHref: string) {
  const hasBase = /<base\b/i.test(html);
  if (hasBase) return html;

  const baseTag = `<base href="${baseHref}">`;

  const headOpen = html.match(/<head\b[^>]*>/i);
  if (headOpen) {
    const idx = headOpen.index ?? 0;
    const insertAt = idx + headOpen[0].length;
    return `${html.slice(0, insertAt)}${baseTag}${html.slice(insertAt)}`;
  }

  const htmlOpen = html.match(/<html\b[^>]*>/i);
  if (htmlOpen) {
    const idx = htmlOpen.index ?? 0;
    const insertAt = idx + htmlOpen[0].length;
    return `${html.slice(0, insertAt)}<head>${baseTag}</head>${html.slice(insertAt)}`;
  }

  return `<!doctype html><html><head>${baseTag}</head><body>${html}</body></html>`;
}
