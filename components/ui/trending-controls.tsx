"use client";

import type { SortKey, TimeframeKey } from "@/lib/trending";
import { DropdownSelect } from "@/components/ui/dropdown-select";

const SORT_OPTIONS: Array<{ value: SortKey; label: string }> = [
  { value: "latest", label: "Latest" },
  { value: "views", label: "Popular" },
  { value: "downloads", label: "Most downloaded" },
];

const TIMEFRAME_OPTIONS: Array<{ value: TimeframeKey; label: string }> = [
  { value: "all", label: "All time" },
  { value: "3days", label: "Trending (3 days)" },
  { value: "week", label: "This week" },
  { value: "month", label: "This month" },
  { value: "year", label: "This year" },
];

type TrendingControlsProps = {
  sort: SortKey;
  timeframe: TimeframeKey;
  onSortChange: (next: SortKey) => void;
  onTimeframeChange: (next: TimeframeKey) => void;
  triggerClassName?: string;
};

export function TrendingControls({
  sort,
  timeframe,
  onSortChange,
  onTimeframeChange,
  triggerClassName = "h-10 min-w-[170px]",
}: TrendingControlsProps) {
  return (
    <>
      <DropdownSelect
        value={sort}
        onChange={(next) => {
          onSortChange(next);
          if (next === "latest") onTimeframeChange("all");
        }}
        options={SORT_OPTIONS}
        menuLabel="Sort"
        triggerClassName={triggerClassName}
      />
      <DropdownSelect
        value={timeframe}
        onChange={(next) => {
          onTimeframeChange(next);
          if (next !== "all" && sort === "latest") onSortChange("views");
        }}
        options={TIMEFRAME_OPTIONS}
        menuLabel="Time"
        triggerClassName={triggerClassName}
        disabled={sort === "latest"}
      />
    </>
  );
}

