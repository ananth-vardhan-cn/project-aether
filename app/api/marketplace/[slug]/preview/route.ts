import { NextResponse } from "next/server";

import { AccessError, enforceGate, getMarketplaceTemplateGate } from "@/lib/access-gating";
import { downloadMarketplaceTextFile, getMarketplaceTemplateManifest } from "@/lib/marketplace-supabase";
import { withIsolatedHtmlPreviewHeaders } from "@/lib/html-preview-security";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  try {
    const gate = await getMarketplaceTemplateGate(slug);
    if (!gate) {
      return NextResponse.json({ error: "Preview not available." }, { status: 404 });
    }
    await enforceGate(request, gate);

    const manifest = await getMarketplaceTemplateManifest(slug);
    if (!manifest?.entryPath) {
      return NextResponse.json({ error: "Preview entry not found." }, { status: 404 });
    }
    if (!manifest.entryPath.toLowerCase().endsWith(".html")) {
      return NextResponse.json({ error: "Preview supports self-contained HTML only." }, { status: 400 });
    }

    const fileRes = await downloadMarketplaceTextFile({ slug, filePath: manifest.entryPath });
    if (fileRes.kind !== "text") {
      return NextResponse.json({ error: "Preview not available." }, { status: 404 });
    }

    const baseHref = `/api/marketplace/${slug}/asset/`;
    const withBase = injectBaseHref(fileRes.content, baseHref);
    return new NextResponse(withBase, {
      headers: withIsolatedHtmlPreviewHeaders(),
    });
  } catch (err: unknown) {
    if (err instanceof AccessError) {
      return NextResponse.json(err.payload, { status: err.status });
    }
    return NextResponse.json({ error: "Preview not available." }, { status: 404 });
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

