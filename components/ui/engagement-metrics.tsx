import { Download, Eye } from "lucide-react";

import { cn } from "@/lib/utils";

type EngagementMetricsProps = {
  views?: number;
  downloads?: number;
  showZero?: boolean;
  tone?: "default" | "onMedia";
  className?: string;
};

const formatCompact = (value: number) =>
  new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);

export function EngagementMetrics({
  views,
  downloads,
  showZero = false,
  tone = "default",
  className,
}: EngagementMetricsProps) {
  const normalizedViews = typeof views === "number" ? views : null;
  const normalizedDownloads = typeof downloads === "number" ? downloads : null;
  const showViews = normalizedViews != null && (showZero || normalizedViews > 0);
  const showDownloads =
    normalizedDownloads != null && (showZero || normalizedDownloads > 0);

  if (!showViews && !showDownloads) return null;

  const textClass =
    tone === "onMedia" ? "text-white/60" : "text-muted-foreground";

  return (
    <span
      className={cn(
        "inline-flex items-center gap-3 text-[11px] font-medium",
        textClass,
        className
      )}
    >
      {showViews ? (
        <span className="inline-flex items-center gap-1">
          <Eye className="size-3.5 opacity-70" />
          {formatCompact(normalizedViews!)}
        </span>
      ) : null}
      {showDownloads ? (
        <span className="inline-flex items-center gap-1">
          <Download className="size-3.5 opacity-70" />
          {formatCompact(normalizedDownloads!)}
        </span>
      ) : null}
    </span>
  );
}

