"use client";

import * as React from "react";
import { Skeleton } from "@/components/ui/skeleton";

export function BrowseCardSkeleton({ dense = false }: { dense?: boolean }) {
  return (
    <div className="group block space-y-3">
      <div className="relative aspect-[16/10] overflow-hidden rounded-2xl border border-border/70 bg-muted shadow-sm">
        <Skeleton className="absolute inset-0 rounded-none" />
      </div>

      <div className="space-y-2 px-4">
        <div className="flex items-start justify-between gap-3">
          <Skeleton className="h-6 w-2/3 rounded-lg" />
          <Skeleton className="h-5 w-12 rounded-full" />
        </div>

        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <Skeleton className="h-5 w-5 rounded-full" />
            <Skeleton className="h-4 w-20 rounded-md" />
          </div>
          {dense ? (
            <Skeleton className="h-4 w-10 rounded-md" />
          ) : (
            <Skeleton className="h-4 w-24 rounded-md" />
          )}
        </div>
      </div>
    </div>
  );
}

