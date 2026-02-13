import { Eye, Repeat2 } from "lucide-react";

import { cn } from "@/lib/utils";

type EngagementMetricsProps = {
  views?: number;
  remixes?: number;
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
  remixes,
  tone = "default",
  className,
}: EngagementMetricsProps) {
  const normalizedViews = typeof views === "number" ? views : null;
  const normalizedRemixes = typeof remixes === "number" ? remixes : null;
  const showViews = normalizedViews != null && normalizedViews > 0;
  const showRemixes = normalizedRemixes != null && normalizedRemixes > 0;

  if (!showViews && !showRemixes) return null;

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
      {showRemixes ? (
        <span className="inline-flex items-center gap-1">
          <Repeat2 className="size-3.5 opacity-70" />
          {formatCompact(normalizedRemixes!)}
        </span>
      ) : null}
    </span>
  );
}

