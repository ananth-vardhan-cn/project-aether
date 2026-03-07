"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

type CoverMediaProps = {
  src: string;
  alt: string;
  className?: string;
  loading?: "eager" | "lazy";
  referrerPolicy?: React.ImgHTMLAttributes<HTMLImageElement>["referrerPolicy"];
};

/**
 * Card-friendly media presentation with a single image decode path.
 */
export function CoverMedia({
  src,
  alt,
  className,
  loading = "lazy",
  referrerPolicy,
}: CoverMediaProps) {
  return (
    <div
      className={cn(
        "relative h-full w-full overflow-hidden bg-[radial-gradient(circle_at_top,_rgba(255,255,255,0.22),_transparent_58%),linear-gradient(180deg,rgba(15,23,42,0.12),rgba(15,23,42,0.04))] bg-muted",
        className
      )}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={alt}
        loading={loading}
        referrerPolicy={referrerPolicy}
        className="absolute inset-0 h-full w-full object-contain"
        decoding="async"
      />
    </div>
  );
}
