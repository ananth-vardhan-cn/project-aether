import { NextResponse } from "next/server";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const UTM_SOURCE = process.env.UNSPLASH_UTM_SOURCE || "marketplace-ui";
const UTM_MEDIUM = "referral";

function withUtm(url: string) {
  if (!url) return "";
  try {
    const u = new URL(url);
    u.searchParams.set("utm_source", UTM_SOURCE);
    u.searchParams.set("utm_medium", UTM_MEDIUM);
    return u.toString();
  } catch {
    return url;
  }
}

type UnsplashSearchResult = {
  id: string;
  urls?: { raw?: string; full?: string; regular?: string; small?: string };
  links?: { html?: string };
  user?: {
    name?: string;
    links?: { html?: string };
  };
};

const MAX_QUERY_CHARS = 180;
const UNSPLASH_TIMEOUT_MS = 12_000;
const UNSPLASH_RATE_LIMIT = {
  limit: 60,
  windowMs: 60_000,
} as const;

export async function GET(request: Request) {
  const clientIp = getClientIp(request);
  const rateLimit = checkRateLimit({
    key: `api:unsplash:${clientIp}`,
    limit: UNSPLASH_RATE_LIMIT.limit,
    windowMs: UNSPLASH_RATE_LIMIT.windowMs,
  });
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "Too many requests. Please wait and try again." },
      {
        status: 429,
        headers: {
          "Cache-Control": "no-store",
          "Retry-After": String(rateLimit.retryAfterSeconds),
        },
      }
    );
  }

  const accessKey = process.env.UNSPLASH_ACCESS_KEY;
  if (!accessKey) {
    return NextResponse.json(
      { error: "Unsplash is not configured. Set UNSPLASH_ACCESS_KEY on the server." },
      { status: 500 }
    );
  }

  const url = new URL(request.url);
  const query = (url.searchParams.get("q") || "").trim().slice(0, MAX_QUERY_CHARS);
  const perPage = Math.min(36, Math.max(1, Number(url.searchParams.get("perPage") || "24")));
  const page = Math.min(10, Math.max(1, Number(url.searchParams.get("page") || "1")));

  if (!query) {
    return NextResponse.json({ results: [] }, { headers: { "Cache-Control": "no-store" } });
  }

  const apiUrl = new URL("https://api.unsplash.com/search/photos");
  apiUrl.searchParams.set("query", query);
  apiUrl.searchParams.set("page", String(page));
  apiUrl.searchParams.set("per_page", String(perPage));

  let results: UnsplashSearchResult[] = [];
  try {
    const res = await fetch(apiUrl.toString(), {
      headers: {
        Authorization: `Client-ID ${accessKey}`,
        "Accept-Version": "v1",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(UNSPLASH_TIMEOUT_MS),
    });

    if (!res.ok) {
      return NextResponse.json(
        { error: `Unsplash error (${res.status}).` },
        { status: 502, headers: { "Cache-Control": "no-store" } }
      );
    }

    const json = (await res.json().catch(() => null)) as null | { results?: UnsplashSearchResult[] };
    results = Array.isArray(json?.results) ? json.results : [];
  } catch {
    return NextResponse.json(
      { error: "Unable to reach Unsplash right now." },
      { status: 502, headers: { "Cache-Control": "no-store" } }
    );
  }

  const mapped = results
    .map((item) => {
      const thumbUrl = item.urls?.small || item.urls?.regular || "";
      const fullUrl = item.urls?.full || item.urls?.raw || item.urls?.regular || "";
      const imageUrl = withUtm(item.links?.html || "");
      const photographerName = item.user?.name || "Unknown";
      const photographerUrl = withUtm(item.user?.links?.html || "");
      if (!thumbUrl || !fullUrl || !imageUrl) return null;
      return {
        id: item.id,
        thumbUrl,
        fullUrl,
        imageUrl,
        photographerName,
        photographerUrl,
      };
    })
    .filter((v): v is NonNullable<typeof v> => Boolean(v));

  return NextResponse.json(
    { results: mapped },
    { headers: { "Cache-Control": "no-store" } }
  );
}
