export type ListingSort = "latest" | "views" | "downloads";
export type ListingTimeframe = "all" | "trending" | "week" | "month" | "year";

const ALLOWED_SORTS = new Set<ListingSort>(["latest", "views", "downloads"]);
const ALLOWED_TIMEFRAMES = new Set<ListingTimeframe>(["all", "trending", "week", "month", "year"]);

export function parseListingSort(value: string | null | undefined): ListingSort {
  const normalized = String(value ?? "latest").toLowerCase();
  return ALLOWED_SORTS.has(normalized as ListingSort) ? (normalized as ListingSort) : "latest";
}

export function parseListingTimeframe(value: string | null | undefined): ListingTimeframe {
  const normalized = String(value ?? "all").toLowerCase();
  return ALLOWED_TIMEFRAMES.has(normalized as ListingTimeframe)
    ? (normalized as ListingTimeframe)
    : "all";
}

export function parsePositiveInt(value: string | null | undefined, fallback: number) {
  const parsed = Number(value ?? String(fallback));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function getTimeCutoffIso(timeframe: ListingTimeframe) {
  if (timeframe === "all") return null;
  const now = Date.now();
  const oneHourMs = 60 * 60 * 1000;
  switch (timeframe) {
    case "trending":
      return new Date(now - 24 * oneHourMs).toISOString();
    case "week":
      return new Date(now - 7 * 24 * oneHourMs).toISOString();
    case "month":
      return new Date(now - 30 * 24 * oneHourMs).toISOString();
    case "year":
      return new Date(now - 365 * 24 * oneHourMs).toISOString();
    default:
      return null;
  }
}
