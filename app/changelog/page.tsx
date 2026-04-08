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

const changelogEntries: ChangelogEntry[] = [
  {
    version: "1.0",
    date: "Apr 8, 2026",
    title: "Foryn Launch",
    description: "Foryn is now live with everything you need to generate, refine, and publish polished web experiences from one workspace.",
    improvements: [
      { text: "Generate full web experiences from a single prompt" },
      { text: "Edit layouts, content, and styling inside the studio workspace" },
      { text: "Browse marketplace templates and remix them into your own projects" },
      { text: "Use curated image libraries and publishing tools in one flow" },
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
    return null;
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
                {(entry.improvements?.length || entry.fixes?.length || entry.patches?.length) ? (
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
                ) : null}
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
