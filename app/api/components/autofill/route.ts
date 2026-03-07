import { NextResponse } from "next/server";

import { normalizeComponentCategory } from "@/lib/components-types";
import { requireSupabaseUser } from "@/lib/supabase-admin";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_COMPONENT_CODE_CHARS = 120_000;
const AUTOFILL_TIMEOUT_MS = 20_000;
const AUTOFILL_RATE_LIMIT = {
  limit: 20,
  windowMs: 60_000,
} as const;

type SeoPayload = {
  title?: unknown;
  keywords?: unknown;
  description?: unknown;
};

function getBearerToken(request: Request) {
  const header = request.headers.get("authorization") || "";
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() || "";
}

function asString(value: unknown) {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

function normalizeWhitespace(value: string) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function isLocalHost(hostname: string) {
  const host = String(hostname || "").toLowerCase();
  return host === "localhost" || host === "127.0.0.1" || host === "::1";
}

function getSafeSupabaseFunctionBaseUrl() {
  const raw = asString(process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL).trim();
  if (!raw) throw new Error("Supabase URL is not configured.");

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error("Supabase URL is invalid.");
  }

  const protocol = parsed.protocol.toLowerCase();
  if (protocol !== "https:" && !(protocol === "http:" && isLocalHost(parsed.hostname))) {
    throw new Error("Supabase URL must use HTTPS (or localhost HTTP in development).");
  }

  return parsed.origin.replace(/\/+$/, "");
}

function normalizeTag(raw: string) {
  const cleaned = normalizeWhitespace(raw.toLowerCase().replace(/[^a-z0-9\s-]/g, " "));
  if (!cleaned) return "";
  return cleaned.replace(/\s+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
}

function parseTagsFromKeywords(value: unknown) {
  const base = Array.isArray(value)
    ? value.map((item) => asString(item))
    : asString(value)
        .split(/[,\n]/g)
        .map((item) => item.trim());

  const blocked = new Set(["component", "components", "ui"]);
  const unique = new Set<string>();

  for (const entry of base) {
    const tag = normalizeTag(entry);
    if (!tag) continue;
    if (tag.length < 2 || tag.length > 28) continue;
    if (blocked.has(tag)) continue;
    unique.add(tag);
    if (unique.size >= 10) break;
  }

  return Array.from(unique);
}

function fallbackMetadataFromCode(codeRaw: string) {
  const code = String(codeRaw || "");
  const lower = code.toLowerCase();
  const has = (needle: string) => lower.includes(needle);

  const kind = has("<button")
    ? "button"
    : has("<form")
    ? "form"
    : has("navbar") || has("<nav")
    ? "navbar"
    : has("card")
    ? "card"
    : has("hero")
    ? "hero section"
    : has("footer")
    ? "footer"
    : has("header")
    ? "header"
    : "ui block";

  const modifiers: string[] = [];
  if (has("@keyframes") || has("animation")) modifiers.push("Animated");
  if (has("gradient")) modifiers.push("Gradient");
  if (has("glass") || has("backdrop-filter") || has("backdrop-blur")) modifiers.push("Glass");
  if (has("loader") || has("spinner")) modifiers.push("Loader");

  const titleCore = `${modifiers.slice(0, 2).join(" ")} ${kind}`.trim();
  const title = normalizeWhitespace(titleCore ? `${titleCore} Component` : "Custom UI Component")
    .replace(/\bUi\b/g, "UI")
    .replace(/\bCta\b/g, "CTA");

  const description = normalizeWhitespace(
    `A ${title.toLowerCase()} built for modern interfaces, with reusable styling and interaction states that work well in landing pages, product UIs, and conversion-focused sections.`
  );

  const tagCandidates = [
    kind,
    has("animation") || has("@keyframes") ? "animated" : "",
    has("gradient") ? "gradient" : "",
    has("loader") || has("spinner") ? "loader" : "",
    has("hover") ? "interactive" : "",
    has("tailwind") ? "tailwind" : "",
    has("dark") ? "dark" : "",
    "css",
  ].filter(Boolean);

  const tags = parseTagsFromKeywords(tagCandidates);
  const category = inferComponentCategory({ code, title, tags });

  return {
    title: title.slice(0, 80),
    description: description.slice(0, 220),
    tags,
    category,
  };
}

function inferComponentCategory(args: { code?: string; title?: string; tags?: string[] }) {
  const context = [args.code || "", args.title || "", ...(args.tags || [])].join(" ").toLowerCase();
  const has = (pattern: RegExp) => pattern.test(context);

  if (has(/hero/)) return "hero";
  if (has(/footer/)) return "footer";
  if (has(/header|navbar|nav\b/)) return "header";
  if (has(/form|input|textarea|select\b/)) return "form";
  if (has(/pricing|plan|tier/)) return "pricing";
  if (has(/testimonial|review|quote/)) return "testimonial";
  if (has(/background|particle|canvas|three\.|unicornstudio/)) return "background";
  if (has(/button|cta\b/)) return "button";
  if (has(/card/)) return "card";
  if (has(/section|feature-grid|faq|accordion|content-block/)) return "section";

  return "other";
}

function buildSeoPrompt(code: string) {
  const trimmed = String(code || "").trim();
  const snippet = trimmed.slice(0, 5000);
  return `
Generate marketplace metadata for this UI component snippet.

Component code:
<component_code>
${snippet}
</component_code>

Requirements:
- Title: concise, specific, marketplace-friendly (3-10 words).
- Keywords: 6-10 short tags relevant to this component.
- Description: one sentence (18-32 words) explaining what it is and who it is for.
- Avoid generic filler.
`.trim();
}

async function getSeoSuggestions(token: string, prompt: string): Promise<SeoPayload | null> {
  const supabaseUrl = getSafeSupabaseFunctionBaseUrl();

  const res = await fetch(`${supabaseUrl}/functions/v1/generate-app`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      taskType: "seo_suggestions",
      provider: "gemini",
      modelId: "gemini-3-flash-preview",
      prompt,
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(AUTOFILL_TIMEOUT_MS),
  });

  const body = (await res.json().catch(() => null)) as null | {
    error?: unknown;
    seo?: SeoPayload;
  };

  if (!res.ok) {
    const message = normalizeWhitespace(asString(body?.error || "Auto-fill failed."));
    throw new Error(message || "Auto-fill failed.");
  }

  return body?.seo || null;
}

export async function POST(request: Request) {
  try {
    const user = await requireSupabaseUser(request);
    const clientIp = getClientIp(request);
    const rateLimit = checkRateLimit({
      key: `api:components:autofill:${user.id}:${clientIp}`,
      limit: AUTOFILL_RATE_LIMIT.limit,
      windowMs: AUTOFILL_RATE_LIMIT.windowMs,
    });
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "Too many auto-fill requests. Please wait and try again." },
        {
          status: 429,
          headers: {
            "Cache-Control": "no-store",
            "Retry-After": String(rateLimit.retryAfterSeconds),
          },
        }
      );
    }

    const token = getBearerToken(request);
    if (!token) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
    }

    const body = (await request.json().catch(() => null)) as null | { code?: string };
    const code = asString(body?.code).trim();
    if (!code) {
      return NextResponse.json({ error: "Component code is required." }, { status: 400 });
    }
    if (code.length > MAX_COMPONENT_CODE_CHARS) {
      return NextResponse.json(
        { error: `Component code is too large. Maximum ${MAX_COMPONENT_CODE_CHARS} characters.` },
        { status: 400 }
      );
    }

    const fallback = fallbackMetadataFromCode(code);

    let seo: SeoPayload | null = null;
    try {
      seo = await getSeoSuggestions(token, buildSeoPrompt(code));
    } catch {
      seo = null;
    }

    const title = normalizeWhitespace(asString(seo?.title || fallback.title)).slice(0, 80);
    const description = normalizeWhitespace(asString(seo?.description || fallback.description)).slice(0, 220);
    const tags = parseTagsFromKeywords(seo?.keywords);
    const safeTags = tags.length ? tags : fallback.tags;
    const category = normalizeComponentCategory(
      inferComponentCategory({ code, title, tags: safeTags })
    );

    return NextResponse.json({
      title,
      description,
      tags: safeTags,
      category,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unable to auto-fill metadata.";
    const unauthorized = message.toLowerCase().includes("unauthorized");
    const status = unauthorized ? 401 : 500;
    return NextResponse.json(
      { error: unauthorized ? "Unauthorized." : "Unable to auto-fill metadata right now." },
      { status }
    );
  }
}
