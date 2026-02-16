import { NextResponse } from "next/server";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type ImportSource = "google_sheets" | "notion_document";

const MAX_IMPORT_URL_CHARS = 2_000;
const MAX_IMPORT_RESPONSE_BYTES = 2 * 1024 * 1024;
const IMPORT_FETCH_TIMEOUT_MS = 15_000;
const IMPORT_RATE_LIMIT = {
  limit: 30,
  windowMs: 60_000,
} as const;

function decodeHtmlEntities(input: string) {
  return String(input || "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#x([a-f0-9]+);/gi, (_match, hex) => {
      const parsed = Number.parseInt(hex, 16);
      return Number.isFinite(parsed) ? String.fromCodePoint(parsed) : "";
    })
    .replace(/&#([0-9]+);/g, (_match, num) => {
      const parsed = Number.parseInt(num, 10);
      return Number.isFinite(parsed) ? String.fromCodePoint(parsed) : "";
    });
}

function stripHtml(input: string) {
  return decodeHtmlEntities(
    String(input || "")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/p>/gi, "\n")
      .replace(/<[^>]*>/g, "")
      .replace(/\s+/g, " ")
  ).trim();
}

function extractFirstTableAsTsv(html: string) {
  const tableMatch = html.match(/<table\b[\s\S]*?<\/table>/i);
  if (!tableMatch) return "";

  const tableHtml = tableMatch[0];
  const rows = tableHtml.match(/<tr\b[\s\S]*?<\/tr>/gi) || [];
  const lines: string[] = [];

  for (const row of rows) {
    const cellMatches = [...row.matchAll(/<(td|th)\b[^>]*>([\s\S]*?)<\/\1>/gi)];
    const cells = cellMatches.map((match) => stripHtml(match[2] || ""));
    if (cells.length > 0) {
      lines.push(cells.join("\t"));
    }
  }

  return lines.join("\n").trim();
}

function parseGoogleSheetId(pathname: string) {
  const match = pathname.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  return match?.[1] || "";
}

function parseGoogleGid(url: URL) {
  const fromSearch = url.searchParams.get("gid");
  if (fromSearch) return fromSearch;
  const hash = String(url.hash || "").replace(/^#/, "");
  const hashParams = new URLSearchParams(hash);
  return hashParams.get("gid") || "";
}

function buildGoogleCsvExportUrl(url: URL) {
  if (!/^(docs\.google\.com)$/i.test(url.hostname)) {
    throw new Error("Google Sheets import only supports docs.google.com links.");
  }
  const sheetId = parseGoogleSheetId(url.pathname);
  if (!sheetId) {
    throw new Error("Invalid Google Sheets link.");
  }

  const gid = parseGoogleGid(url);
  const exportUrl = new URL(`https://docs.google.com/spreadsheets/d/${sheetId}/export`);
  exportUrl.searchParams.set("format", "csv");
  if (gid) exportUrl.searchParams.set("gid", gid);
  return exportUrl.toString();
}

function isAllowedNotionHost(hostname: string) {
  return /(^|\.)notion\.so$/i.test(hostname) || /(^|\.)notion\.site$/i.test(hostname);
}

function isAllowedGoogleFetchHost(hostname: string) {
  const host = String(hostname || "").toLowerCase();
  return host === "docs.google.com" || host.endsWith(".googleusercontent.com");
}

async function readTextResponseWithLimit(response: Response, maxBytes: number) {
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.byteLength > maxBytes) {
    throw new Error(`Imported file is too large. Max ${Math.round(maxBytes / 1024 / 1024)}MB.`);
  }
  return buffer.toString("utf-8");
}

async function fetchGoogleSheetsData(rawUrl: string) {
  const url = new URL(rawUrl);
  const fetchUrl = buildGoogleCsvExportUrl(url);
  const response = await fetch(fetchUrl, {
    method: "GET",
    cache: "no-store",
    headers: { Accept: "text/csv,text/plain,*/*" },
    signal: AbortSignal.timeout(IMPORT_FETCH_TIMEOUT_MS),
  });

  const resolvedHost = (() => {
    try {
      return new URL(response.url).hostname;
    } catch {
      return "";
    }
  })();
  if (!isAllowedGoogleFetchHost(resolvedHost)) {
    throw new Error("Google Sheets import resolved to an unsupported host.");
  }

  if (!response.ok) {
    throw new Error(`Google Sheets fetch failed (${response.status}).`);
  }

  const data = (await readTextResponseWithLimit(response, MAX_IMPORT_RESPONSE_BYTES)).trim();
  if (!data) throw new Error("Google Sheets returned empty content.");
  return { data, resolvedUrl: fetchUrl, format: "csv" as const };
}

async function fetchNotionData(rawUrl: string) {
  const url = new URL(rawUrl);
  if (!isAllowedNotionHost(url.hostname)) {
    throw new Error("Notion import only supports notion.so/notion.site links.");
  }

  const response = await fetch(url.toString(), {
    method: "GET",
    cache: "no-store",
    headers: { Accept: "text/csv,text/plain,text/html,*/*" },
    signal: AbortSignal.timeout(IMPORT_FETCH_TIMEOUT_MS),
  });
  const resolvedHost = (() => {
    try {
      return new URL(response.url).hostname;
    } catch {
      return "";
    }
  })();
  if (!isAllowedNotionHost(resolvedHost)) {
    throw new Error("Notion import resolved to an unsupported host.");
  }
  if (!response.ok) {
    throw new Error(`Notion fetch failed (${response.status}).`);
  }

  const contentType = String(response.headers.get("content-type") || "").toLowerCase();
  const rawText = await readTextResponseWithLimit(response, MAX_IMPORT_RESPONSE_BYTES);
  const text = rawText.trim();
  if (!text) throw new Error("Notion link returned empty content.");

  if (contentType.includes("text/csv") || /\.csv($|\?)/i.test(url.toString())) {
    return { data: text, resolvedUrl: url.toString(), format: "csv" as const };
  }

  if (contentType.includes("text/html")) {
    const tsv = extractFirstTableAsTsv(rawText);
    if (!tsv) {
      throw new Error("Could not find a table in the Notion page. Paste data manually.");
    }
    return { data: tsv, resolvedUrl: url.toString(), format: "tsv" as const };
  }

  return { data: text, resolvedUrl: url.toString(), format: "text" as const };
}

export async function POST(request: Request) {
  try {
    const clientIp = getClientIp(request);
    const rateLimit = checkRateLimit({
      key: `api:cms:import-source:${clientIp}`,
      limit: IMPORT_RATE_LIMIT.limit,
      windowMs: IMPORT_RATE_LIMIT.windowMs,
    });
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "Too many import requests. Please wait and try again." },
        {
          status: 429,
          headers: {
            "Cache-Control": "no-store",
            "Retry-After": String(rateLimit.retryAfterSeconds),
          },
        }
      );
    }

    const body = (await request.json().catch(() => null)) as null | {
      source?: ImportSource;
      link?: string;
    };

    const source = (body?.source || "").trim() as ImportSource;
    const link = String(body?.link || "").trim().slice(0, MAX_IMPORT_URL_CHARS);

    if (!link) {
      return NextResponse.json({ error: "Import link is required." }, { status: 400 });
    }
    if (source !== "google_sheets" && source !== "notion_document") {
      return NextResponse.json({ error: "Unsupported import source." }, { status: 400 });
    }

    let url: URL;
    try {
      url = new URL(link);
    } catch {
      return NextResponse.json({ error: "Invalid import URL." }, { status: 400 });
    }
    if (!/^https?:$/i.test(url.protocol)) {
      return NextResponse.json({ error: "Only HTTP(S) links are supported." }, { status: 400 });
    }

    const result = source === "google_sheets"
      ? await fetchGoogleSheetsData(url.toString())
      : await fetchNotionData(url.toString());

    return NextResponse.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to fetch import data.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
