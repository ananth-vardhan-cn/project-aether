import type { Metadata } from "next";
import Link from "next/link";

import { siteConfig } from "@/lib/site-config";

export const metadata: Metadata = {
  title: "FAQ",
  description: "Answers to common questions about Badger, Studio, templates, plans, publishing, and support.",
};

type FaqItem = {
  question: string;
  answer: string;
};

type FaqSection = {
  title: string;
  eyebrow: string;
  items: FaqItem[];
};

const supportHref = `mailto:${siteConfig.supportEmail}`;
const featureRequestHref = `mailto:${siteConfig.supportEmail}?subject=${encodeURIComponent(`${siteConfig.name} feature request`)}`;

const faqSections: FaqSection[] = [
  {
    title: "Product Basics",
    eyebrow: "Start here",
    items: [
      {
        question: "What is Badger?",
        answer:
          "Badger is a workspace for generating, editing, remixing, publishing, and exporting HTML-based website projects from one Studio environment.",
      },
      {
        question: "Do I need to bring my own AI API key?",
        answer:
          "No. Badger uses app-managed model access, so users do not need to configure separate Gemini, OpenAI, or Anthropic API keys in the product.",
      },
      {
        question: "What can I build with Studio?",
        answer:
          "Studio is focused on website and interface generation. You can create projects, edit generated files, preview changes, and keep working on the project before publishing or exporting where your plan allows it.",
      },
    ],
  },
  {
    title: "Templates And Components",
    eyebrow: "Marketplace",
    items: [
      {
        question: "How do marketplace templates work?",
        answer:
          "A remixable template creates a new project in your Studio workspace. Your copy can be edited without changing the original marketplace listing.",
      },
      {
        question: "Why can some templates not be remixed?",
        answer:
          "Some templates are private, Pro-only, or have source remixing disabled by the creator. In those cases Badger blocks the remix action instead of exposing the source.",
      },
      {
        question: "What are components for?",
        answer:
          "Components are reusable UI or background building blocks that can be explored from the Components section and used as inspiration or assets inside the product flow.",
      },
    ],
  },
  {
    title: "Plans And Billing",
    eyebrow: "Access",
    items: [
      {
        question: "What do paid plans unlock?",
        answer:
          "Paid plans increase usage limits and unlock Pro access such as premium templates or components. The exact limits are shown on the Pricing page.",
      },
      {
        question: "How are payments handled right now?",
        answer:
          "Checkout currently uses Razorpay by default. If a billing request fails, sign in again and retry from the Pricing page.",
      },
      {
        question: "Can I keep using Badger for free?",
        answer:
          "Yes. The Hobby plan is free and has lower prompt and project limits. Upgrade when you need higher limits or Pro access.",
      },
    ],
  },
  {
    title: "Publishing And Support",
    eyebrow: "Going live",
    items: [
      {
        question: "Can I publish a project?",
        answer:
          "Yes. Signed-in users can publish eligible Studio projects through the Publish panel, which creates a public marketplace-style listing for the project.",
      },
      {
        question: "Can I export my project?",
        answer:
          "Studio includes export controls for project files, including HTML or ZIP export where available for the current project and plan.",
      },
      {
        question: "How do I report bugs or request features?",
        answer:
          "Use the footer links to email support, report a bug, or request a feature. Discord support will be added once the community server is ready.",
      },
    ],
  },
];

export default function FaqPage() {
  return (
    <section className="relative isolate overflow-hidden">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="absolute -top-44 left-[12%] h-72 w-72 rounded-full bg-primary/10 blur-3xl" />
        <div className="absolute right-[-12rem] top-28 h-[30rem] w-[30rem] rounded-full bg-foreground/[0.04] blur-3xl" />
      </div>

      <div className="mx-auto grid w-full max-w-7xl gap-10 px-4 pb-16 pt-8 sm:px-6 lg:grid-cols-[0.86fr_1.4fr] lg:px-8 lg:pb-24 lg:pt-14">
        <header className="relative lg:sticky lg:top-24 lg:h-fit">
          <p className="text-xs font-semibold uppercase tracking-[0.28em] text-muted-foreground">
            Product FAQ
          </p>
          <h1 className="mt-4 max-w-xl text-4xl font-semibold tracking-tight text-foreground sm:text-5xl">
            Practical answers before you build.
          </h1>
          <p className="mt-5 max-w-md text-base leading-7 text-muted-foreground">
            A broader product-level FAQ for Badger. Template-specific questions still live on each template detail page.
          </p>

          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              href="/pricing"
              className="inline-flex h-10 items-center justify-center rounded-full bg-foreground px-5 text-sm font-semibold text-background transition hover:opacity-90 active:scale-[0.98]"
            >
              View pricing
            </Link>
            <Link
              href={supportHref}
              className="inline-flex h-10 items-center justify-center rounded-full border border-border bg-background/70 px-5 text-sm font-semibold text-foreground transition hover:border-primary/50 hover:text-primary active:scale-[0.98]"
            >
              Email support
            </Link>
          </div>
        </header>

        <div className="relative space-y-5">
          {faqSections.map((section, sectionIndex) => (
            <section
              key={section.title}
              className="rounded-[2rem] border border-border/80 bg-card/70 p-5 shadow-[0_24px_70px_-48px_rgba(0,0,0,0.35)] sm:p-7"
              style={{ animationDelay: `${sectionIndex * 70}ms` }}
            >
              <div className="mb-5 flex flex-col gap-1 border-b border-border/70 pb-4 sm:flex-row sm:items-end sm:justify-between">
                <h2 className="text-2xl font-semibold tracking-tight text-foreground">
                  {section.title}
                </h2>
                <p className="text-xs font-semibold uppercase tracking-[0.24em] text-muted-foreground">
                  {section.eyebrow}
                </p>
              </div>
              <div className="divide-y divide-border/70">
                {section.items.map((item) => (
                  <article key={item.question} className="py-5 first:pt-0 last:pb-0">
                    <h3 className="text-base font-semibold text-foreground">
                      {item.question}
                    </h3>
                    <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
                      {item.answer}
                    </p>
                  </article>
                ))}
              </div>
            </section>
          ))}

          <div className="rounded-[1.5rem] border border-border/80 bg-background/80 p-5 sm:flex sm:items-center sm:justify-between sm:gap-6">
            <div>
              <p className="text-sm font-semibold text-foreground">Still unsure?</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Send a short note and include the page or project you were looking at.
              </p>
            </div>
            <Link
              href={featureRequestHref}
              className="mt-4 inline-flex h-10 items-center justify-center rounded-full border border-border px-5 text-sm font-semibold text-foreground transition hover:border-primary/50 hover:text-primary active:scale-[0.98] sm:mt-0"
            >
              Ask a question
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
