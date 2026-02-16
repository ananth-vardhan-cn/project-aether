import type { CmsFieldType } from "../hooks/useCmsCollectionDetails";

export type PageTransitionSettings = {
  type: string;
  duration: string;
  easing: string;
  distance: string;
};

export type CmsImportPreviewSource = "paste" | "link";
export type CmsImportHeader = { key: string; label: string };
export type CmsImportPreview = {
  headers: CmsImportHeader[];
  rows: Array<Record<string, string>>;
  rowCount: number;
};

export const DEFAULT_PAGE_TRANSITION: PageTransitionSettings = {
  type: "Instant",
  duration: "300",
  easing: "Ease In Out",
  distance: "12",
};

export const PAGE_TRANSITION_TYPE_OPTIONS = [
  "Instant",
  "Fade",
  "Slide",
  "Slide Left",
  "Slide Right",
  "Slide Up",
  "Slide Down",
  "Scale",
  "Scale Left",
  "Scale Right",
  "Scale Up",
  "Scale Down",
  "Wipe",
  "Wipe Left",
  "Wipe Right",
  "Wipe Up",
  "Wipe Down",
  "Blur",
  "Blur Left",
  "Blur Right",
  "Blur Up",
  "Blur Down",
  "Push",
  "Push Left",
  "Push Right",
  "Push Up",
  "Push Down",
] as const;

export const PAGE_TRANSITION_EASING_OPTIONS = ["Ease In Out", "Ease In", "Ease Out", "Linear"] as const;
export const CMS_ITEM_LIMIT = 100;
export const IMPORT_PREVIEW_ROW_LIMIT = 4;
export const NEW_PAGE_PROMPT_EXAMPLES = [
  "Features section",
  "Products showcase",
  "Pricing plans",
  "About us",
  "Contact + FAQ",
];

export function normalizeTransitionDuration(input: string) {
  const parsed = Number.parseInt(String(input || "").trim(), 10);
  if (!Number.isFinite(parsed) || Number.isNaN(parsed)) return 0;
  return Math.max(0, parsed);
}

export function normalizeTransitionDistance(input: string) {
  const parsed = Number.parseInt(String(input || "").trim(), 10);
  if (!Number.isFinite(parsed) || Number.isNaN(parsed)) return 0;
  return Math.max(0, parsed);
}

export function moveArrayItem<T>(items: T[], fromIndex: number, toIndex: number) {
  if (fromIndex === toIndex) return items.slice();
  if (fromIndex < 0 || fromIndex >= items.length) return items.slice();
  if (toIndex < 0 || toIndex >= items.length) return items.slice();
  const next = items.slice();
  const [entry] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, entry);
  return next;
}

function normalizeImportFieldKey(input: string) {
  const value = String(input || "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, "_")
    .replace(/[^a-z0-9_]/g, "")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "");
  return value || "field";
}

export function slugifyItemValue(input: string) {
  const value = String(input || "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
  return value || "item";
}

function parseDelimitedLine(line: string, delimiter: string) {
  const values: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (char === "\"") {
      if (inQuotes && line[index + 1] === "\"") {
        current += "\"";
        index += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (char === delimiter && !inQuotes) {
      values.push(current.trim());
      current = "";
      continue;
    }
    current += char;
  }
  values.push(current.trim());
  return values;
}

export function inferCmsFieldTypeFromValues(values: string[]): CmsFieldType {
  const nonEmpty = values
    .map((entry) => String(entry || "").trim())
    .filter(Boolean);
  if (nonEmpty.length === 0) return "text";

  const isBoolean = nonEmpty.every((entry) => /^(true|false|yes|no|1|0)$/i.test(entry));
  if (isBoolean) return "boolean";

  const isNumber = nonEmpty.every((entry) => /^-?\d+(\.\d+)?$/.test(entry));
  if (isNumber) return "number";

  const isDate = nonEmpty.every((entry) => !Number.isNaN(Date.parse(entry)));
  if (isDate) return "date";

  const isUrl = nonEmpty.every((entry) => /^https?:\/\//i.test(entry));
  if (isUrl) return "url";

  return "text";
}

function extractThemeTokenSummary(homeHtml: string) {
  const source = String(homeHtml || "");
  if (!source.trim()) return "";
  const classMatches = source.matchAll(/class=["']([^"']+)["']/gi);
  const tokenCounts = new Map<string, number>();
  for (const match of classMatches) {
    const classText = String(match[1] || "").trim();
    if (!classText) continue;
    const tokens = classText.split(/\s+/).filter(Boolean);
    for (const token of tokens) {
      if (!/^(bg|text|border|from|to|via|ring|font|rounded|shadow|tracking|leading|space-y|gap|px|py|mx|my|max-w|min-h|w-|h-)/.test(token)) {
        continue;
      }
      tokenCounts.set(token, (tokenCounts.get(token) || 0) + 1);
    }
  }

  const topTokens = Array.from(tokenCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([token]) => token)
    .slice(0, 28);
  if (topTokens.length === 0) return "";
  return topTokens.join(", ");
}

export function buildPendingPagePrompt(args: {
  userRequest: string;
  pageTitle: string;
  pageSlug: string;
  pageFileName: string;
  homeHtml: string;
}) {
  const themeTokenSummary = extractThemeTokenSummary(args.homeHtml);
  const themeHint = themeTokenSummary
    ? `- Reuse this homepage Tailwind style token palette/patterns where appropriate: ${themeTokenSummary}.`
    : `- Reuse the existing homepage style system and visual language.`;
  return [
    `Create content for a NEW page in an existing site.`,
    `Target page: "${args.pageTitle}"`,
    `Target route slug: "${args.pageSlug}"`,
    `Target file: "${args.pageFileName}"`,
    ``,
    `User request for this page:`,
    args.userRequest,
    ``,
    `Critical constraints:`,
    `- Keep the homepage and existing pages unchanged.`,
    `- Follow the same design system as homepage: color tokens, fonts, spacing rhythm, component style, button style, card style, section density, and overall visual language.`,
    themeHint,
    `- Build complete, production-quality HTML for this page only.`,
  ].join("\n");
}

export function coerceImportedValue(fieldType: CmsFieldType, value: string): unknown {
  const raw = String(value || "").trim();
  if (!raw) {
    if (fieldType === "boolean") return false;
    if (fieldType === "number") return 0;
    return "";
  }
  if (fieldType === "boolean") return /^(true|yes|1)$/i.test(raw);
  if (fieldType === "number") {
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return raw;
}

export function parseCmsImportPreview(text: string, firstRowHeader: boolean): CmsImportPreview {
  const rawLines = String(text || "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (rawLines.length === 0) {
    throw new Error("Paste CSV or tab-separated rows to preview import.");
  }

  const firstLine = rawLines[0] || "";
  const tabCount = (firstLine.match(/\t/g) || []).length;
  const commaCount = (firstLine.match(/,/g) || []).length;
  const delimiter = tabCount > commaCount ? "\t" : ",";
  const tableRows = rawLines.map((line) => parseDelimitedLine(line, delimiter));
  const maxColumns = Math.max(...tableRows.map((row) => row.length));

  const dedupe = new Set<string>();
  const buildUniqueKey = (seed: string, fallbackIndex: number) => {
    let key = normalizeImportFieldKey(seed);
    if (!key) key = `field_${fallbackIndex + 1}`;
    if (!dedupe.has(key)) {
      dedupe.add(key);
      return key;
    }
    let suffix = 2;
    while (dedupe.has(`${key}_${suffix}`)) suffix += 1;
    const next = `${key}_${suffix}`;
    dedupe.add(next);
    return next;
  };

  let labels: string[];
  let dataRows: string[][];
  if (firstRowHeader) {
    labels = Array.from({ length: maxColumns }, (_, index) => String(tableRows[0]?.[index] || "").trim() || `Column ${index + 1}`);
    dataRows = tableRows.slice(1);
  } else {
    labels = Array.from({ length: maxColumns }, (_, index) => `Column ${index + 1}`);
    dataRows = tableRows;
  }

  const headers: CmsImportHeader[] = labels.map((label, index) => ({
    label,
    key: buildUniqueKey(label, index),
  }));

  const rows = dataRows
    .filter((row) => row.some((value) => String(value || "").trim().length > 0))
    .map((row) => {
      const normalized: Record<string, string> = {};
      headers.forEach((header, index) => {
        normalized[header.key] = String(row[index] || "").trim();
      });
      return normalized;
    });

  if (rows.length === 0) {
    throw new Error("No data rows found after parsing. Paste at least one row.");
  }

  return {
    headers,
    rows,
    rowCount: rows.length,
  };
}
