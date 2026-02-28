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
 * Card-friendly media presentation:
 * - Foreground shows the full image (contain) so nothing is cropped.
 * - Background fills the card (cover + blur) so the container never looks empty/letterboxed.
 */
export function CoverMedia({
  src,
  alt,
  className,
  loading = "lazy",
  referrerPolicy,
}: CoverMediaProps) {
  return (
    <div className={cn("relative h-full w-full overflow-hidden bg-muted", className)}>
      {/* Background fill */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt=""
        aria-hidden="true"
        loading={loading}
        referrerPolicy={referrerPolicy}
        className="absolute inset-0 h-full w-full scale-[1.12] object-cover opacity-35 blur-2xl"
        decoding="async"
      />
      {/* Foreground full image */}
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

