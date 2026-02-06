export const SORT_KEYS = ["latest", "views", "downloads"] as const;
export type SortKey = (typeof SORT_KEYS)[number];

export const TIMEFRAME_KEYS = ["all", "3days", "week", "month", "year"] as const;
export type TimeframeKey = (typeof TIMEFRAME_KEYS)[number];

export function parseSortKey(value: string | null | undefined): SortKey {
  const raw = String(value ?? "latest").toLowerCase() as SortKey;
  return SORT_KEYS.includes(raw) ? raw : "latest";
}

export function parseTimeframeKey(value: string | null | undefined): TimeframeKey {
  const raw = String(value ?? "all").toLowerCase() as TimeframeKey;
  return TIMEFRAME_KEYS.includes(raw) ? raw : "all";
}

export function getCreatedAtCutoffIso(timeframe: TimeframeKey): string | null {
  if (timeframe === "all") return null;
  const now = new Date();
  const cutoff = new Date(now);
  switch (timeframe) {
    case "3days":
      cutoff.setDate(cutoff.getDate() - 3);
      break;
    case "week":
      cutoff.setDate(cutoff.getDate() - 7);
      break;
    case "month":
      cutoff.setMonth(cutoff.getMonth() - 1);
      break;
    case "year":
      cutoff.setFullYear(cutoff.getFullYear() - 1);
      break;
  }
  return cutoff.toISOString();
}

