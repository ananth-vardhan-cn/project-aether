"use client";

import { usePathname } from "next/navigation";
import { ReactNode } from "react";

export function LayoutWrapper({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const isStudio = pathname.startsWith("/studio");

  return (
    <div
      className={
        isStudio
          ? "bg-background text-foreground relative h-screen overflow-hidden"
          : "bg-background text-foreground relative min-h-screen"
      }
    >
      {children}
    </div>
  );
}
