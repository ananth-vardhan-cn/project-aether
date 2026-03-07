import { NextResponse } from "next/server";

import { buildComponentSrcDoc } from "@/lib/componentPreview";
import { AccessError, enforceGate, getComponentGate } from "@/lib/access-gating";
import { withIsolatedHtmlPreviewHeaders } from "@/lib/html-preview-security";
import { coerceComponentCodeObjectPath, normalizeComponentStorageSlug } from "@/lib/storage-path-guards";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type RouteProps = {
  params: Promise<{ slug: string }>;
};

function asString(value: unknown) {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

export async function GET(request: Request, { params }: RouteProps) {
  const { slug } = await params;
  const url = new URL(request.url);
  const stageParam = (url.searchParams.get("stage") || "").toLowerCase();
  const stage = stageParam === "light" ? "light" : "dark";

  try {
    const gate = await getComponentGate(slug);
    if (!gate) {
      return NextResponse.json({ error: "Not found." }, { status: 404 });
    }
    await enforceGate(request, gate);

    const admin = getSupabaseAdminClient();
    const { data, error } = await admin
      .from("components_library")
      .select("slug,code_path,background,is_public")
      .eq("slug", slug)
      .eq("is_public", true)
      .maybeSingle();

    if (error || !data) {
      return NextResponse.json({ error: "Not found." }, { status: 404 });
    }

    const row = data as Record<string, unknown>;
    const componentSlug = normalizeComponentStorageSlug(asString(row["slug"]) || slug);
    const codePath = coerceComponentCodeObjectPath(componentSlug, row["code_path"]);
    if (!codePath) {
      return NextResponse.json({ error: "Not found." }, { status: 404 });
    }

    const { data: file, error: dlError } = await admin.storage.from("components").download(codePath);
    if (dlError || !file) {
      return NextResponse.json({ error: "Not found." }, { status: 404 });
    }

    const buf = Buffer.from(await file.arrayBuffer());
    const code = buf.toString("utf-8");

    const backgroundRaw = asString((data as Record<string, unknown>)["background"]).trim();
    const background = backgroundRaw ? backgroundRaw.replace(/^#/, "").toLowerCase() : undefined;

    const html = buildComponentSrcDoc({
      code,
      background,
      stage,
    });

    return new NextResponse(html, {
      headers: withIsolatedHtmlPreviewHeaders(),
    });
  } catch (err: unknown) {
    if (err instanceof AccessError) {
      return NextResponse.json(err.payload, { status: err.status });
    }
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
}
