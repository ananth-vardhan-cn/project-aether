"use client";

type BrowserSortKey = "latest" | "views" | "downloads";
type BrowserTimeKey = "all" | "trending" | "week" | "month" | "year";

type BrowserSortOption = {
  value: BrowserSortKey;
  label: string;
};

type BrowserTimeOption = {
  value: BrowserTimeKey;
  label: string;
};

export const BROWSER_SORT_OPTIONS: BrowserSortOption[] = [
  { value: "latest", label: "Latest" },
  { value: "views", label: "Most viewed" },
  { value: "downloads", label: "Most downloaded" },
];

export const BROWSER_TIME_OPTIONS: BrowserTimeOption[] = [
  { value: "all", label: "All time" },
  { value: "trending", label: "24 hours" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
  { value: "year", label: "Year" },
];
