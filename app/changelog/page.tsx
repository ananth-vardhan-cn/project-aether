"use client";

import { useState } from "react";
import Link from "next/link";
import { siteConfig } from "@/lib/site-config";

type ChangelogItem = {
  text: string;
  link?: { text: string; href: string };
};

type ChangelogEntry = {
  version: string;
  date: string;
  title: string;
  description: string;
  improvements?: ChangelogItem[];
  fixes?: ChangelogItem[];
  patches?: ChangelogItem[];
};

// Add your changelog entries here (newest first)
const changelogEntries: ChangelogEntry[] = [
  {
    version: "1.9.0",
    date: "Apr 7, 2025",
    title: "Major Performance Optimization",
    description: "Generation speed improved by 60-75%. Apps now generate in ~2-3 minutes instead of 4-10 minutes.",
    improvements: [
      { text: "Cloud Run integration for faster processing" },
      { text: "Reduced context size from 140K to 60K characters" },
      { text: "DB write throttling (60-70% fewer writes)" },
      { text: "Pro plan token limit increased to 65K" },
    ],
    fixes: [
      { text: "Fixed stale job detection timing" },
    ],
    patches: [],
  },
  {
    version: "1.8.5",
    date: "Apr 7, 2025",
    title: "Layout & Spacing Improvements",
    description: "Fixed inconsistent gaps and spacing issues in generated apps.",
    improvements: [
      { text: "Added layout rules for consistent padding (py-16 to py-24)" },
      { text: "Enforced grid gap limits (gap-6 to gap-8)" },
    ],
    fixes: [
      { text: "Fixed weird large gaps between sections" },
      { text: "Fixed broken grid layouts" },
    ],
    patches: [],
  },
  {
    version: "1.8.4",
    date: "Apr 7, 2025",
    title: "Build Plan Enhancements",
    description: "Build plans now appear immediately and include more detailed information.",
    improvements: [
      { text: "Build plan shows immediately when generation starts" },
      { text: "Structured build plan format with sections, features, and style info" },
    ],
    fixes: [],
    patches: [
      { text: "Fixed build plan not appearing until end of generation" },
    ],
  },
  {
    version: "1.8.3",
    date: "Apr 7, 2025",
    title: "Terms & Privacy Pages",
    description: "Added comprehensive legal pages with Badger-specific content.",
    improvements: [
      { text: "Added Terms of Service page" },
      { text: "Added Privacy Policy page with 'Privacy at a Glance' summary" },
      { text: "Updated footer links" },
    ],
    fixes: [],
    patches: [],
  },
  {
    version: "1.8.0",
    date: "Apr 1, 2025",
    title: "Pro Plan Token Limit Increase",
    description: "Increased maximum output tokens for Pro users.",
    improvements: [
      { text: "Pro plan token limit increased from 24K to 65K" },
      { text: "Allows for larger and more detailed generated apps" },
    ],
    fixes: [],
    patches: [],
  },
  {
    version: "1.7.5",
    date: "Mar 28, 2025",
    title: "Marketplace Templates",
    description: "Browse and remix community templates from the marketplace.",
    improvements: [
      { text: "Template browsing and discovery" },
      { text: "One-click remix to your workspace" },
      { text: "Publish your own templates" },
    ],
    fixes: [],
    patches: [],
  },
  {
    version: "1.7.0",
    date: "Mar 20, 2025",
    title: "Image Generation",
    description: "Generate and browse curated image packs for your projects.",
    improvements: [
      { text: "Curated image pack generation" },
      { text: "Unsplash integration for stock photos" },
    ],
    fixes: [],
    patches: [],
  },
];

function AccordionSection({
  title,
  count,
  items,
  defaultOpen = false,
}: {
  title: string;
  count: number;
  items: ChangelogItem[];
  defaultOpen?: boolean;
}) {
  const [isOpen, setIsOpen] = useState(defaultOpen);

  if (count === 0) {
    return (
      <div className="flex items-center justify-between border-b border-border/50 py-3 text-sm text-muted-foreground/60">
        <span>{title} ({count})</span>
        <svg
          className="h-5 w-5 opacity-30"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={1.5}
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
      </div>
    );
  }

  return (
    <div className="border-b border-border/50 last:border-b-0">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className={`flex w-full items-center justify-between py-3 text-sm transition-colors hover:text-foreground ${
          isOpen ? "text-foreground" : "text-muted-foreground"
        }`}
      >
        <span className={isOpen ? "font-medium" : ""}>{title} ({count})</span>
        <svg
          className={`h-5 w-5 transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={1.5}
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
      </button>
      {isOpen && (
        <ul className="pb-4 pl-1 text-sm text-muted-foreground">
          {items.map((item, idx) => (
            <li key={idx} className="flex items-start gap-2 py-1">
              <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-muted-foreground/60" />
              <span>
                {item.text}
                {item.link && (
                  <>
                    {" "}
                    <Link
                      href={item.link.href}
                      className="text-primary underline-offset-4 hover:underline"
                    >
                      {item.link.text}
                    </Link>
                  </>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function ChangelogPage() {
  return (
    <section className="relative isolate min-h-screen">
      {/* Ambient background */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -top-44 left-[12%] h-72 w-72 rounded-full bg-primary/10 blur-3xl" />
        <div className="absolute right-[-12rem] top-28 h-[30rem] w-[30rem] rounded-full bg-foreground/[0.04] blur-3xl" />
      </div>

      <div className="mx-auto w-full max-w-5xl px-4 pb-16 pt-8 sm:px-6 lg:px-8 lg:pb-24 lg:pt-14">
        {/* Header */}
        <header className="mb-12 flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="text-4xl font-semibold tracking-tight text-foreground sm:text-5xl">
              {siteConfig.name} Changelog
              <span className="ml-1 inline-block h-[1.1em] w-[3px] animate-blink bg-foreground align-middle" />
            </h1>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/faq"
              className="inline-flex h-10 items-center justify-center rounded-full border border-border bg-background px-5 text-sm font-medium text-foreground transition-all hover:border-foreground/30 hover:bg-muted/50"
            >
              View FAQ
            </Link>
            <Link
              href={`mailto:${siteConfig.supportEmail}`}
              className="inline-flex h-10 items-center justify-center rounded-full border border-border bg-background px-5 text-sm font-medium text-foreground transition-all hover:border-foreground/30 hover:bg-muted/50"
            >
              Contact support
            </Link>
          </div>
        </header>

        {/* Changelog table header */}
        <div className="mb-6 grid grid-cols-[100px_1fr] gap-4 border-b border-border/80 pb-3 text-sm font-medium text-muted-foreground sm:grid-cols-[140px_1fr]">
          <div>Version</div>
          <div>Description</div>
        </div>

        {/* Changelog entries */}
        <div className="space-y-6">
          {changelogEntries.map((entry, index) => (
            <article
              key={`${entry.version}-${index}`}
              className="grid grid-cols-[100px_1fr] gap-4 sm:grid-cols-[140px_1fr]"
            >
              {/* Version & Date */}
              <div className="space-y-1 pt-5">
                <p className="text-sm font-medium text-foreground">{entry.version}</p>
                <p className="text-xs text-muted-foreground">{entry.date}</p>
              </div>

              {/* Content Card */}
              <div className="rounded-2xl rounded-l-[4px] border-l-4 border-l-border/80 bg-card/50 p-5 shadow-sm">
                {/* Title & Description row */}
                <div className="mb-4 grid gap-4 lg:grid-cols-[280px_1fr]">
                  <h2 className="text-lg font-semibold text-foreground">
                    {entry.title}
                  </h2>
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    {entry.description}
                  </p>
                </div>

                {/* Accordion sections */}
                <div className="border-t border-border/50 pt-2">
                  <AccordionSection
                    title="Improvements"
                    count={entry.improvements?.length || 0}
                    items={entry.improvements || []}
                  />
                  <AccordionSection
                    title="Fixes"
                    count={entry.fixes?.length || 0}
                    items={entry.fixes || []}
                  />
                  <AccordionSection
                    title="Patches"
                    count={entry.patches?.length || 0}
                    items={entry.patches || []}
                  />
                </div>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
