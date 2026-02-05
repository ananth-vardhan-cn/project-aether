import { NextResponse } from "next/server";

import { buildComponentSrcDoc } from "@/lib/componentPreview";
import type { ComponentCategory } from "@/lib/components-types";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type RouteProps = {
  params: Promise<{ slug: string }>;
};

function asString(value: unknown) {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

const ALLOWED_CATEGORIES: ComponentCategory[] = [
  "hero",
  "section",
  "button",
  "card",
  "background",
  "header",
  "footer",
  "form",
  "pricing",
  "testimonial",
  "other",
];

export async function GET(request: Request, { params }: RouteProps) {
  const { slug } = await params;
  const url = new URL(request.url);
  const stageParam = (url.searchParams.get("stage") || "").toLowerCase();
  const stage = stageParam === "light" ? "light" : "dark";

  try {
    const admin = getSupabaseAdminClient();
    const { data, error } = await admin
      .from("components_library")
      .select("code_path,background,category,is_public")
      .eq("slug", slug)
      .eq("is_public", true)
      .maybeSingle();

    if (error || !data) {
      return NextResponse.json({ error: "Not found." }, { status: 404 });
    }

    const codePath = asString((data as Record<string, unknown>)["code_path"]);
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
    const categoryRaw = asString((data as Record<string, unknown>)["category"]).trim() as ComponentCategory;
    const category = ALLOWED_CATEGORIES.includes(categoryRaw) ? categoryRaw : undefined;

    const html = buildComponentSrcDoc({
      code,
      background,
      category,
      stage,
    });

    return new NextResponse(html, {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
}
