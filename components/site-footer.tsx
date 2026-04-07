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

function DiscordIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={className}
      fill="currentColor"
    >
      <path d="M19.54 5.33A18.14 18.14 0 0 0 15.1 4c-.2.36-.42.84-.58 1.22a16.92 16.92 0 0 0-5.05 0A12.7 12.7 0 0 0 8.89 4a18.2 18.2 0 0 0-4.44 1.34C1.64 9.5.88 13.56 1.26 17.57A18.36 18.36 0 0 0 6.7 20.3c.44-.59.83-1.22 1.16-1.88-.64-.24-1.25-.54-1.82-.9.15-.11.3-.23.44-.35a13 13 0 0 0 11.04 0c.14.12.29.24.44.35-.57.36-1.18.66-1.82.9.33.66.72 1.29 1.16 1.88a18.3 18.3 0 0 0 5.45-2.73c.44-4.65-.74-8.67-3.21-12.24ZM8.52 15.12c-1.06 0-1.93-.96-1.93-2.14s.85-2.14 1.93-2.14 1.95.97 1.93 2.14c0 1.18-.86 2.14-1.93 2.14Zm6.96 0c-1.06 0-1.93-.96-1.93-2.14s.85-2.14 1.93-2.14 1.95.97 1.93 2.14c0 1.18-.85 2.14-1.93 2.14Z" />
    </svg>
  );
}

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
          ? [{ title: "Join Discord", kind: "discord" as const }]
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
                        ariaLabel="Join the Badger Discord"
                        title="Join Discord"
                        className="inline-flex w-fit items-center justify-center gap-2 text-center text-muted-foreground transition-colors hover:text-primary"
                      >
                        {item.title}
                        <DiscordIcon className="size-4 translate-y-[1px]" />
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

        <div className="mt-10 grid gap-3 border-t border-border/70 pt-6 text-xs text-muted-foreground sm:grid-cols-3 sm:items-center">
          <p className="text-center sm:text-left">&copy; {year} {siteConfig.name}. All rights reserved.</p>
          <div className="flex justify-center">
            {user && session?.access_token ? (
              <DiscordLinkButton
                accessToken={session.access_token}
                ariaLabel="Join the Badger Discord"
                title="Join Discord"
                className="inline-flex items-center justify-center gap-2 text-center transition-colors hover:text-primary"
              >
                Join Discord
                <DiscordIcon className="size-4 translate-y-[1px]" />
              </DiscordLinkButton>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 sm:justify-end">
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
