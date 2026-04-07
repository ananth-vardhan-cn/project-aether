"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/aether/hooks/useAuth";
import { DiscordLinkButton } from "@/components/discord-link-button";
import { siteConfig } from "@/lib/site-config";

type SiteFooterProps = {
  forceVisible?: boolean;
};

type FooterLink = {
  title: string;
  href?: string;
  note?: string;
  kind?: "discord";
};

type FooterSection = {
  title: string;
  links: FooterLink[];
};

export function SiteFooter({ forceVisible = false }: SiteFooterProps) {
  const pathname = usePathname();
  const { user, session } = useAuth();
  if (!forceVisible && (pathname.startsWith("/studio") || pathname.startsWith("/share"))) return null;

  const year = new Date().getFullYear();
  const supportHref = `mailto:${siteConfig.supportEmail}`;
  const bugReportHref = `mailto:${siteConfig.supportEmail}?subject=${encodeURIComponent(`${siteConfig.name} bug report`)}`;
  const featureRequestHref = `mailto:${siteConfig.supportEmail}?subject=${encodeURIComponent(`${siteConfig.name} feature request`)}`;
  const footerSections: FooterSection[] = [
    {
      title: "Product",
      links: [
        { title: "Studio", href: "/studio" },
        { title: "Pricing", href: "/pricing" },
        { title: "Images", href: "/images" },
      ],
    },
    {
      title: "Explore",
      links: [
        { title: "Templates", href: "/marketplace" },
        { title: "Components", href: "/components" },
      ],
    },
    {
      title: "Resources",
      links: [
        { title: "FAQ", href: "/faq" },
        { title: "Documentation", href: "/docs/install-nextjs" },
        { title: "Email support", href: supportHref },
        { title: "Report a bug", href: bugReportHref },
        { title: "Request a feature", href: featureRequestHref },
        ...(user && session?.access_token
          ? [{ title: "Discord", kind: "discord" as const }]
          : []),
        { title: "Terms", href: "/terms" },
        { title: "Privacy", href: "/privacy" },
      ],
    },
  ];

  return (
    <footer className="border-t border-border/80 bg-background">
      <div className="mx-auto w-full max-w-[1200px] px-4 py-12 sm:px-6">
        <div className="grid gap-10 lg:grid-cols-[1.35fr_2fr]">
          <div>
            <Link
              href="/studio"
              className="brand-wordmark text-foreground text-[1.05rem] transition-colors hover:text-primary"
            >
              {siteConfig.name.toLowerCase()}
            </Link>
            <p className="mt-3 max-w-sm text-sm leading-6 text-muted-foreground">
              {siteConfig.description}
            </p>
            <p className="mt-5 text-xs text-muted-foreground">
              Generate, publish, and remix deployable HTML experiences from one workspace.
            </p>
          </div>

          <div className="grid gap-8 sm:grid-cols-3">
            {footerSections.map((section) => (
              <div key={section.title} className="text-sm">
                <p className="text-sm font-semibold text-foreground">{section.title}</p>
                <div className="mt-3 flex flex-col gap-2.5">
                  {section.links.map((item) => (
                    item.kind === "discord" ? (
                      <DiscordLinkButton
                        key={item.title}
                        accessToken={session?.access_token}
                        className="w-fit text-left text-muted-foreground transition-colors hover:text-primary"
                      >
                        {item.title}
                      </DiscordLinkButton>
                    ) : item.href ? (
                      <Link
                        key={item.title}
                        href={item.href}
                        className="w-fit text-muted-foreground transition-colors hover:text-primary"
                      >
                        {item.title}
                      </Link>
                    ) : (
                      <span
                        key={item.title}
                        className="inline-flex w-fit items-center gap-2 text-muted-foreground/70"
                      >
                        {item.title}
                        {item.note ? (
                          <span className="rounded-full border border-border px-1.5 py-0.5 text-[10px] uppercase tracking-[0.14em] text-muted-foreground/70">
                            {item.note}
                          </span>
                        ) : null}
                      </span>
                    )
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-10 flex flex-col gap-3 border-t border-border/70 pt-6 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>&copy; {year} {siteConfig.name}. All rights reserved.</p>
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            <Link href="/studio" className="transition-colors hover:text-primary">
              Start building
            </Link>
            <Link href="/marketplace" className="transition-colors hover:text-primary">
              Browse templates
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
