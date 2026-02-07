"use client";

import { Button } from "@/components/ui/button";

type BrowserSortOption = {
  value: "latest" | "views" | "downloads";
  label: string;
};

type BrowserTimeOption = {
  value: "all" | "trending" | "week" | "month" | "year";
  label: string;
};

export type BrowserSortKey = BrowserSortOption["value"];
export type BrowserTimeKey = BrowserTimeOption["value"];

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

export const TEMPLATE_ACCENTS = [
  "bg-gradient-to-br from-[#2f20ff] via-[#3d27e8] to-[#1a1338]",
  "bg-gradient-to-br from-[#2a1792] via-[#3421ab] to-[#17153d]",
  "bg-gradient-to-br from-[#dce78f] via-[#cce46f] to-[#9eb94a]",
  "bg-gradient-to-br from-[#1d2e57] via-[#24417a] to-[#19273f]",
] as const;

type CardStyleToggleProps = {
  useFramerStyleCards: boolean;
  setUseFramerStyleCards: (next: boolean) => void;
  useAccentFrame: boolean;
  setUseAccentFrame: (next: boolean) => void;
};

export function CardStyleToggle({
  useFramerStyleCards,
  setUseFramerStyleCards,
  useAccentFrame,
  setUseAccentFrame,
}: CardStyleToggleProps) {
  return (
    <div className="ml-auto flex flex-wrap items-center gap-2">
      <div className="flex items-center gap-1 rounded-lg border border-border/80 bg-background p-1">
        <Button
          type="button"
          size="sm"
          variant={useFramerStyleCards ? "default" : "ghost"}
          onClick={() => setUseFramerStyleCards(true)}
          aria-pressed={useFramerStyleCards}
        >
          New style
        </Button>
        <Button
          type="button"
          size="sm"
          variant={useFramerStyleCards ? "ghost" : "default"}
          onClick={() => setUseFramerStyleCards(false)}
          aria-pressed={!useFramerStyleCards}
        >
          Old style
        </Button>
      </div>
      <div className="flex items-center gap-1 rounded-lg border border-border/80 bg-background p-1">
        <Button
          type="button"
          size="sm"
          variant={!useAccentFrame ? "default" : "ghost"}
          onClick={() => setUseAccentFrame(false)}
          disabled={!useFramerStyleCards}
          aria-pressed={!useAccentFrame}
        >
          Clean image
        </Button>
        <Button
          type="button"
          size="sm"
          variant={useAccentFrame ? "default" : "ghost"}
          onClick={() => setUseAccentFrame(true)}
          disabled={!useFramerStyleCards}
          aria-pressed={useAccentFrame}
        >
          Accent frame
        </Button>
      </div>
    </div>
  );
}
