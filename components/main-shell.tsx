"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

export function MainShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isStudioPage = pathname.startsWith("/studio");
  const isFullBleed = isStudioPage || pathname.startsWith("/share");
  const isTightTop = pathname.startsWith("/pricing");
  const [isStudioLanding, setIsStudioLanding] = useState(isStudioPage);

  useEffect(() => {
    if (!isStudioPage) {
      setIsStudioLanding(false);
      return;
    }

    const searchParams = new URLSearchParams(window.location.search);
    const hasStudioBuildContext = Boolean(
      String(searchParams.get("project") || "").trim() ||
        String(searchParams.get("remixTemplate") || "").trim() ||
        String(searchParams.get("remixPrompt") || "").trim() ||
        String(searchParams.get("page") || "").trim() ||
        String(searchParams.get("cmsInvite") || "").trim() ||
        searchParams.get("cms") === "1"
    );
    setIsStudioLanding(!hasStudioBuildContext);

    type StudioViewStateDetail = { viewState?: string };

    const handleViewStateChange: EventListener = (event) => {
      const custom = event as CustomEvent<StudioViewStateDetail>;
      setIsStudioLanding(custom.detail?.viewState === "LANDING");
    };

    window.dispatchEvent(new CustomEvent("studio:requestViewState"));
    window.addEventListener("studio:viewStateChange", handleViewStateChange);

    return () => window.removeEventListener("studio:viewStateChange", handleViewStateChange);
  }, [isStudioPage, pathname]);

  return (
    <main
      className={
        isFullBleed
          ? `relative w-full px-0 pb-0 pt-0 overflow-hidden ${
              isStudioLanding ? "h-[calc(100dvh-4rem)]" : "h-full"
            }`
          : `relative mx-auto w-full max-w-[1440px] px-4 pb-24 ${isTightTop ? "pt-0" : "pt-10"} sm:px-6`
      }
    >
      {children}
    </main>
  );
}
