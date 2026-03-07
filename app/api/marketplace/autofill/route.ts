import { NextResponse } from "next/server";

import { inferTemplateCategory, normalizeTemplateCategory } from "@/lib/marketplace-types";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { requireSupabaseUser } from "@/lib/supabase-admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_HTML_CHARS = 180_000;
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

const BLOCKED_TAG_PARTS = new Set([
  "a",
  "an",
  "and",
  "app",
  "build",
  "building",
  "create",
  "created",
  "css",
  "done",
  "for",
  "from",
  "full",
  "generate",
  "generated",
  "here",
  "high",
  "html",
  "in",
  "is",
  "it",
  "javascript",
  "js",
  "make",
  "modern",
  "next",
  "no",
  "of",
  "page",
  "react",
  "site",
  "tailwind",
  "template",
  "the",
  "this",
  "to",
  "vite",
  "web",
  "website",
  "with",
  "write",
]);

function isBlockedTag(tag: string) {
  const normalized = normalizeTag(tag);
  if (!normalized) return true;
  const parts = normalized.split("-").filter(Boolean);
  if (!parts.length) return true;
  if (parts.length > 4) return true;
  if (parts.some((part) => BLOCKED_TAG_PARTS.has(part))) return true;
  if (/^\d+$/.test(normalized)) return true;
  if (/^(landing-page|web-app|website|homepage|home-page)$/i.test(normalized)) return true;
  return false;
}

function parseTags(value: unknown) {
  const base = Array.isArray(value)
    ? value.map((item) => asString(item))
    : asString(value)
        .split(/[,\n;|]/g)
        .map((item) => item.trim());

  const unique = new Set<string>();

  for (const entry of base) {
    const tag = normalizeTag(entry);
    if (!tag) continue;
    if (tag.length < 2 || tag.length > 32) continue;
    if (isBlockedTag(tag)) continue;
    unique.add(tag);
    if (unique.size >= 10) break;
  }

  return Array.from(unique);
}

function stripInstructionLeadIn(value: string) {
  return normalizeWhitespace(
    String(value || "")
      .replace(/^[\s"'`]+|[\s"'`]+$/g, "")
      .replace(
        /^(?:write|build|create|design|generate|make|develop|craft)(?:\s+(?:a|an|the))?\s+/i,
        ""
      )
      .replace(/\b(?:full|complete|responsive|modern)\b/gi, " ")
      .replace(/\b(?:html|css|javascript|js|react|next\.?js|tailwind)\b/gi, " ")
  );
}

function normalizeListingTitle(value: string) {
  const cleaned = normalizeWhitespace(
    stripInstructionLeadIn(
      decodeEntities(String(value || ""))
        .replace(/[|:]+/g, " ")
        .replace(/\s*[-/]\s*/g, " ")
    )
  );
  if (!cleaned) return "";
  return cleaned
    .replace(/\bAi\b/g, "AI")
    .replace(/\bSaas\b/g, "SaaS")
    .replace(/\bApi\b/g, "API")
    .replace(/\bUi\b/g, "UI");
}

function isWeakListingTitle(value: string) {
  const cleaned = normalizeListingTitle(value);
  if (!cleaned) return true;
  const wordCount = cleaned.split(/\s+/).filter(Boolean).length;
  if (wordCount < 2 || wordCount > 9) return true;
  if (/^(?:home|homepage|website|web app|app|untitled project)$/i.test(cleaned)) return true;
  if (/\b(?:write|build|create|generate|design|develop|make)\b/i.test(cleaned)) return true;
  if (/\b(?:template template|page page)\b/i.test(cleaned)) return true;
  return false;
}

function pickBestListingTitle(candidates: string[]) {
  for (const candidate of candidates) {
    const normalized = normalizeListingTitle(candidate);
    if (!normalized || isWeakListingTitle(normalized)) continue;
    return normalized.slice(0, 80);
  }

  const fallback = normalizeListingTitle(candidates.find(Boolean) || "Website");
  return fallback.slice(0, 80) || "Website";
}

function isWeakListingDescription(value: string) {
  const cleaned = normalizeWhitespace(value);
  if (!cleaned) return true;
  const wordCount = cleaned.split(/\s+/).filter(Boolean).length;
  if (wordCount < 10 || wordCount > 36) return true;
  if (
    /\b(?:seamless|next-gen|innovative|cutting-edge|revolutionary|premium|effortless|elevate)\b/i.test(
      cleaned
    )
  ) {
    return true;
  }
  if (/\b(?:write|build|create|generate)\b/i.test(cleaned)) return true;
  return false;
}

function decodeEntities(input: string) {
  return input
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

function stripHtmlToText(html: string) {
  return normalizeWhitespace(
    decodeEntities(
      String(html || "")
        .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
        .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
        .replace(/<!--[\s\S]*?-->/g, " ")
        .replace(/<[^>]+>/g, " ")
    )
  );
}

function matchTagContents(html: string, tagName: string) {
  const matches = Array.from(
    String(html || "").matchAll(new RegExp(`<${tagName}\\b[^>]*>([\\s\\S]*?)</${tagName}>`, "gi"))
  );
  return matches
    .map((match) => stripHtmlToText(match[1] || ""))
    .filter(Boolean);
}

function matchMetaContent(html: string, name: string) {
  const lowerName = name.toLowerCase();
  const matches = Array.from(String(html || "").matchAll(/<meta\b[^>]*>/gi));
  for (const match of matches) {
    const tag = match[0] || "";
    const nameMatch = tag.match(/\b(?:name|property)=["']?([^"' >]+)["']?/i);
    const contentMatch = tag.match(/\bcontent=["']([^"']*)["']/i);
    if (!nameMatch || !contentMatch) continue;
    if (String(nameMatch[1] || "").toLowerCase() !== lowerName) continue;
    const content = stripHtmlToText(contentMatch[1] || "");
    if (content) return content;
  }
  return "";
}

function hasContext(context: string, pattern: RegExp) {
  return pattern.test(context);
}

function collectDeterministicTags(args: {
  html: string;
  pageSlug: string;
  projectName: string;
  title: string;
}) {
  const headings = [
    ...matchTagContents(args.html, "h1"),
    ...matchTagContents(args.html, "h2"),
  ].slice(0, 4);
  const metaKeywords = matchMetaContent(args.html, "keywords");
  const context = [
    args.title,
    args.projectName,
    args.pageSlug,
    ...headings,
    metaKeywords,
    stripHtmlToText(args.html).slice(0, 1200),
  ]
    .join(" ")
    .toLowerCase();

  const candidates = [
    hasContext(context, /\bai\b|artificial intelligence|llm|prompt|agent|automation/) ? "ai" : "",
    hasContext(context, /\bapi\b|json|database|data extraction|scraping|parser|headless browser/) ? "api" : "",
    hasContext(context, /\bdashboard\b|analytics|metric|chart|admin/) ? "dashboard" : "",
    hasContext(context, /\bsaas\b|software|platform|workspace|productivity/) ? "saas" : "",
    hasContext(context, /\bportfolio\b|case study|selected work|showreel/) ? "portfolio" : "",
    hasContext(context, /\bagency\b|studio|creative services|branding/) ? "agency" : "",
    hasContext(context, /\becommerce\b|store|shop|checkout|cart|catalog|product page/) ? "ecommerce" : "",
    hasContext(context, /\bfinance\b|fintech|trading|investment|banking|payments|invoice/) ? "finance" : "",
    hasContext(context, /\bblog\b|cms|article|newsroom|magazine|editorial|content/) ? "content" : "",
    hasContext(context, /\bcloud\b|infrastructure|devops|deployment|hosting|platform engineering/) ? "technology" : "",
    hasContext(context, /\bpricing\b|plan|tier|subscription/) ? "pricing" : "",
    hasContext(context, /\blogin\b|sign in|auth|authentication/) ? "login" : "",
    hasContext(context, /\bhero\b|headline|cta|call to action/) ? "hero" : "",
    hasContext(context, /\bmarketing\b|landing\b|conversion|growth/) ? "marketing" : "",
  ].filter(Boolean);

  const tags = parseTags(candidates);
  return tags.length ? tags : parseTags([args.pageSlug, args.title, args.projectName, ...headings]);
}

function toTitleCase(value: string) {
  return normalizeWhitespace(value)
    .split(" ")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function fallbackMetadataFromHtml(args: {
  html: string;
  pageSlug: string;
  projectName: string;
  buildSummary: string;
  latestPrompt: string;
}) {
  const titleTag = matchTagContents(args.html, "title")[0] || "";
  const headings = [
    ...matchTagContents(args.html, "h1"),
    ...matchTagContents(args.html, "h2"),
  ].filter(Boolean);
  const paragraphs = matchTagContents(args.html, "p").filter(Boolean);
  const metaDescription = matchMetaContent(args.html, "description");
  const metaKeywords = matchMetaContent(args.html, "keywords");
  const text = stripHtmlToText(args.html).slice(0, 600);

  const pageLabel =
    args.pageSlug === "home" ? "Home" : toTitleCase(args.pageSlug.replace(/[-_/]+/g, " "));
  const bestHeading = headings.find((entry) => entry.length >= 6) || "";
  const ogTitle = matchMetaContent(args.html, "og:title");
  const contextTitle =
    normalizeWhitespace(args.buildSummary.split(/[.!?\n]/g)[0] || "") ||
    normalizeWhitespace(args.latestPrompt.split(/[.!?\n]/g)[0] || "");
  const title = pickBestListingTitle([
    ogTitle,
    bestHeading,
    titleTag,
    contextTitle,
    args.projectName,
    pageLabel,
    "Website",
  ]);

  const descriptionSeed =
    metaDescription ||
    paragraphs.find((entry) => entry.length >= 40) ||
    text ||
    `${title} is a modern website page built for product, brand, and conversion-focused experiences.`;

  const description = normalizeWhitespace(descriptionSeed).slice(0, 220);

  const tags = parseTags([
    ...parseTags(metaKeywords),
    ...collectDeterministicTags({
      html: args.html,
      pageSlug: args.pageSlug,
      projectName: args.projectName,
      title,
    }),
  ]);
  const safeTags = tags.length ? tags : parseTags(["marketing", pageLabel, title]);

  return {
    title,
    description,
    tags: safeTags,
  };
}

function buildSeoPrompt(args: {
  html: string;
  pageSlug: string;
  projectName: string;
  buildSummary: string;
  latestPrompt: string;
}) {
  const snippet = String(args.html || "").trim().slice(0, 7000);
  return `
Generate publish metadata for this website page.

Project name: ${args.projectName || "Untitled project"}
Page slug: ${args.pageSlug || "home"}
Latest user prompt: ${args.latestPrompt || "Not available"}
Build summary: ${args.buildSummary || "Not available"}

Page HTML:
<page_html>
${snippet}
</page_html>

Requirements:
- Use the HTML and visible page content as the primary source of truth.
- Use the user prompt and build summary only as secondary context when the HTML is ambiguous.
- Title: concise, specific, and polished like a real listing title (2-6 words). It should sound like the actual product/app/page name, not a raw prompt and not a copied all-caps hero line.
- Prefer a brand + category or product + descriptor title if the context supports it.
- Keywords: 6-10 short, high-intent SEO keywords relevant to the actual product/page.
- Description: one sentence (18-30 words) describing what the page is and who it is for.
- Avoid filler, generic AI phrasing, and vague adjectives.
- Do not use words like "build", "create", "write", or "generate" in the title or description.
- Do not say "modern", "innovative", "seamless", "next-gen", or "cutting-edge".
- Do not output a sentence as the title.
- Do not mention HTML/CSS/JavaScript unless the page itself is explicitly about those technologies.
- Do not output prompt fragments, implementation notes, stack choices, or style directions as keywords.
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
      key: `api:marketplace:autofill:${user.id}:${clientIp}`,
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

    const body = (await request.json().catch(() => null)) as null | {
      html?: string;
      pageSlug?: string;
      projectName?: string;
      buildSummary?: string;
      latestPrompt?: string;
    };

    const html = asString(body?.html).trim();
    const pageSlug = normalizeWhitespace(asString(body?.pageSlug).trim().toLowerCase()) || "home";
    const projectName = normalizeWhitespace(asString(body?.projectName)) || "Untitled project";
    const buildSummary = normalizeWhitespace(asString(body?.buildSummary));
    const latestPrompt = normalizeWhitespace(asString(body?.latestPrompt));

    if (!html) {
      return NextResponse.json({ error: "HTML is required." }, { status: 400 });
    }
    if (html.length > MAX_HTML_CHARS) {
      return NextResponse.json(
        { error: `HTML is too large. Maximum ${MAX_HTML_CHARS} characters.` },
        { status: 400 }
      );
    }

    const fallback = fallbackMetadataFromHtml({ html, pageSlug, projectName, buildSummary, latestPrompt });

    let seo: SeoPayload | null = null;
    try {
      seo = await getSeoSuggestions(token, buildSeoPrompt({ html, pageSlug, projectName, buildSummary, latestPrompt }));
    } catch {
      seo = null;
    }

    const suggestedTitle = normalizeWhitespace(asString(seo?.title));
    const suggestedDescription = normalizeWhitespace(asString(seo?.description));
    const title = (
      isWeakListingTitle(suggestedTitle) ? fallback.title : normalizeListingTitle(suggestedTitle)
    ).slice(0, 80);
    const description = (
      isWeakListingDescription(suggestedDescription) ? fallback.description : suggestedDescription
    ).slice(0, 220);
    const safeTags = fallback.tags;
    const category = normalizeTemplateCategory(
      inferTemplateCategory({
        title,
        summary: description,
        tags: safeTags,
      })
    );

    return NextResponse.json({
      title,
      description,
      keywords: safeTags.join(", "),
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
