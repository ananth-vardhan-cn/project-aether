import { describe, expect, it } from "vitest";

import {
  buildSummaryToPoints,
  summarizeBuildPlan,
  summarizeBuildSummary,
} from "@/lib/build-summary";

describe("build summary helpers", () => {
  it("compresses a checklist-like build plan into a short future-tense summary", () => {
    const rawPlan = `1. **Setup & Configuration**: Initialize HTML5 document, integrate Tailwind CSS via CDN, configure custom fonts.
2. **Hero Section**: Create a massive, typography-driven hero section with animated background orbs and a bold CTA.
3. **Infinite Marquee**: Add a scrolling text banner.
4. **Footer**: A massive, screen-width typography footer with essential links.`;

    const summary = summarizeBuildPlan(rawPlan);

    expect(summary.startsWith("I'm going to build a site with")).toBe(true);
    expect(summary.includes("**")).toBe(false);
    expect(summary.includes("1.")).toBe(false);
    expect(summary.includes("2.")).toBe(false);
    expect(summary.includes("hero section")).toBe(true);
  });

  it("keeps completed build summaries in done-form", () => {
    const summary = summarizeBuildSummary("1. Hero section. 2. Footer. 3. Scroll animations.");

    expect(summary.startsWith("Done!")).toBe(true);
    expect(summary.includes("hero section")).toBe(true);
    expect(summary.includes("footer")).toBe(true);
  });

  it("turns a completed build summary into bullet points", () => {
    expect(
      buildSummaryToPoints("1. Added hero section. 2. Added pricing grid. 3. Added footer CTA.")
    ).toEqual([
      "Added hero section",
      "Added pricing grid",
      "Added footer CTA",
    ]);
  });
});
