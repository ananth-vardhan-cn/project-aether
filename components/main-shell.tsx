"use client";

import { usePathname } from "next/navigation";

export function MainShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isFullBleed = pathname.startsWith("/studio") || pathname.startsWith("/share");
  const isTightTop = pathname.startsWith("/pricing");

  return (
    <main
      className={
        isFullBleed
          ? "relative w-full h-full px-0 pb-0 pt-0 overflow-hidden"
          : `relative mx-auto w-full max-w-[1440px] px-4 pb-24 ${isTightTop ? "pt-0" : "pt-10"} sm:px-6`
      }
    >
      {children}
    </main>
  );
}
