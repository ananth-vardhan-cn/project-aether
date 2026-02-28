"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";

type ImageWithSkeletonProps = Omit<
  React.ImgHTMLAttributes<HTMLImageElement>,
  "onLoad" | "onError"
> & {
  wrapperClassName?: string;
  onLoadStateChange?: (state: { loaded: boolean; failed: boolean }) => void;
  onLoad?: (event: React.SyntheticEvent<HTMLImageElement>) => void;
  onError?: (event: React.SyntheticEvent<HTMLImageElement>) => void;
};

export function ImageWithSkeleton({
  wrapperClassName,
  className,
  onLoadStateChange,
  onLoad,
  onError,
  alt = "",
  ...props
}: ImageWithSkeletonProps) {
  const [loaded, setLoaded] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  const imgRef = React.useRef<HTMLImageElement | null>(null);

  const setState = React.useCallback((next: { loaded: boolean; failed: boolean }) => {
    setLoaded(next.loaded);
    setFailed(next.failed);
    onLoadStateChange?.(next);
  }, [onLoadStateChange]);

  const setImgRef = React.useCallback((node: HTMLImageElement | null) => {
    imgRef.current = node;
    if (!node) return;
    if (node.complete) {
      if (node.naturalWidth > 0) setState({ loaded: true, failed: false });
      else setState({ loaded: false, failed: true });
    }
  }, [setState]);

  return (
    <div className={cn("relative h-full w-full", wrapperClassName)}>
      {!loaded && !failed ? (
        <Skeleton className="absolute inset-0 rounded-none" aria-hidden="true" />
      ) : null}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={setImgRef}
        alt={alt}
        {...props}
        className={cn(
          "h-full w-full transition-opacity duration-300",
          loaded && !failed ? "opacity-100" : "opacity-0",
          className
        )}
        onLoad={(event) => {
          setState({ loaded: true, failed: false });
          onLoad?.(event);
        }}
        onError={(event) => {
          setState({ loaded: false, failed: true });
          onError?.(event);
        }}
      />
    </div>
  );
}
