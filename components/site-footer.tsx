"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { siteConfig } from "@/lib/site-config";

type SiteFooterProps = {
  forceVisible?: boolean;
};

export function SiteFooter({ forceVisible = false }: SiteFooterProps) {
  const pathname = usePathname();
  if (!forceVisible && (pathname.startsWith("/studio") || pathname.startsWith("/share"))) return null;

  return (
    <footer className="bg-background border-t">
      <div className="mx-auto grid w-full max-w-[1200px] gap-8 px-4 py-12 sm:px-6 md:grid-cols-[1.2fr_1fr_1fr]">
        <div>
          <p className="brand-wordmark text-foreground text-[1.05rem]">
            {siteConfig.name.toLowerCase()}
          </p>
          <p className="text-muted-foreground mt-3 max-w-sm text-sm">
            {siteConfig.description}
          </p>
        </div>
        <div className="text-sm">
          <p className="text-foreground text-sm font-semibold">Templates</p>
          <div className="mt-3 flex flex-col gap-2">
            {siteConfig.nav.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="text-foreground transition-colors hover:text-primary"
              >
                {item.title}
              </Link>
            ))}
          </div>
        </div>
        <div className="text-sm">
          <p className="text-foreground text-sm font-semibold">Studio</p>
          <div className="text-foreground mt-3 flex flex-col gap-2">
            <span>Licensing</span>
            <span>Support</span>
            <span>Submit a template</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
