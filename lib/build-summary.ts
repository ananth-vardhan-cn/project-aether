function normalizeWhitespace(value: string) {
  return String(value || "")
    .replace(/\r/g, "\n")
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function splitSummaryPoints(summary: string) {
  return normalizeWhitespace(summary)
    .replace(/\s+(?=\d+\.\s+\*?\*?)/g, "\n")
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function cleanPoint(point: string) {
  return normalizeWhitespace(
    point
      .replace(/^done!?\s*/i, "")
      .replace(/^\d+\.\s*/, "")
      .replace(/^[-*\u2022]\s*/, "")
      .replace(/\*\*/g, "")
      .replace(/^[A-Z][A-Za-z0-9/&\-\s]{1,40}:\s*/, "")
      .replace(/^(?:initialize|integrate|configure|define|implement|create|add|design|write|build|use|ensure|include|craft)\s+/i, "")
      .replace(/\b(?:within the tailwind config script|via cdn|in `<style>`|using tailwind utilities|using glassmorphism|using vanilla javascript)\b/gi, "")
      .replace(/\s+,/g, ",")
      .replace(/\s+\./g, ".")
  );
}

function cleanBulletPoint(point: string) {
  return normalizeWhitespace(
    point
      .replace(/^done!?\s*/i, "")
      .replace(/^\d+\.\s*/, "")
      .replace(/^[-*\u2022]\s*/, "")
      .replace(/\*\*/g, "")
      .replace(/\s+,/g, ",")
      .replace(/\s+\./g, ".")
  ).replace(/[.;:]+$/g, "");
}

function looksLikeChecklist(summary: string) {
  const normalized = normalizeWhitespace(summary);
  if (!normalized) return false;
  return (
    /\d+\.\s/.test(normalized) ||
    /(?:^|\n)\s*[-*\u2022]\s+/m.test(normalized) ||
    normalized.includes("**") ||
    /sections created as bullet points/i.test(normalized)
  );
}

function pushFeature(features: string[], value: string) {
  const normalized = normalizeWhitespace(value);
  if (!normalized) return;
  const key = normalized.toLowerCase();
  if (!features.some((entry) => entry.toLowerCase() === key)) {
    features.push(normalized);
  }
}

function extractFeatureHighlights(summary: string) {
  const features: string[] = [];
  const points = splitSummaryPoints(summary).map(cleanPoint);
  const joined = points.join(" ").toLowerCase();

  points.forEach((point) => {
    const lower = point.toLowerCase();
    if (/\bhero\b/.test(lower)) pushFeature(features, "a bold hero section");
    if (/\bnav|navigation|header\b/.test(lower)) pushFeature(features, "clear top-level navigation");
    if (/\bmanifesto|statement\b/.test(lower)) pushFeature(features, "a manifesto-style storytelling section");
    if (/\bmarquee\b/.test(lower)) pushFeature(features, "a scrolling marquee banner");
    if (/\bbento|grid|feature(s)?\b/.test(lower)) pushFeature(features, "an editorial feature grid");
    if (/\btestimonial\b/.test(lower)) pushFeature(features, "social proof sections");
    if (/\bpricing\b/.test(lower)) pushFeature(features, "pricing and conversion sections");
    if (/\bfaq\b/.test(lower)) pushFeature(features, "an FAQ section");
    if (/\bfooter\b/.test(lower)) pushFeature(features, "a strong call-to-action footer");
    if (/\bcursor\b/.test(lower)) pushFeature(features, "custom cursor interactions");
    if (/\bscroll[- ]?reveal|intersectionobserver|scroll animation\b/.test(lower)) {
      pushFeature(features, "scroll-reveal motion");
    }
    if (/\bglassmorphism|blur|mesh gradient|background orb|gradient\b/.test(lower)) {
      pushFeature(features, "layered visual effects");
    }
    if (/\bmobile|responsive|breakpoint\b/.test(lower)) pushFeature(features, "a mobile-responsive layout");
    if (/\bdashboard|analytics|metrics|chart\b/.test(lower)) pushFeature(features, "dashboard-style data views");
    if (/\bform\b/.test(lower)) pushFeature(features, "interactive forms");
  });

  if (features.length === 0) {
    points
      .filter((point) => point.length >= 18)
      .slice(0, 5)
      .forEach((point) => pushFeature(features, point.replace(/[.;:]+$/g, "")));
  }

  if (/\bdashboard|analytics|metrics|chart\b/.test(joined)) return { kind: "dashboard", features };
  if (/\blanding|hero|footer|cta|marketing|manifesto\b/.test(joined)) return { kind: "site", features };
  return { kind: "app", features };
}

function joinList(values: string[]) {
  if (values.length <= 1) return values[0] || "";
  if (values.length === 2) return `${values[0]} and ${values[1]}`;
  return `${values.slice(0, -1).join(", ")}, and ${values[values.length - 1]}`;
}

function trimToSentences(summary: string) {
  const normalized = normalizeWhitespace(summary);
  const sentences = normalized
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
  return sentences.slice(0, 2).join(" ");
}

export function summarizeBuildSummary(summary: string) {
  const normalized = normalizeWhitespace(summary);
  if (!normalized) return "";

  if (!looksLikeChecklist(normalized) && normalized.length <= 260) {
    return /^done!?/i.test(normalized) ? normalized : `Done! ${normalized}`;
  }

  const { kind, features } = extractFeatureHighlights(normalized);
  if (features.length === 0) {
    const fallback = trimToSentences(normalized);
    return /^done!?/i.test(fallback) ? fallback : `Done! ${fallback}`;
  }

  const intro =
    kind === "dashboard"
      ? `Done! This app delivers ${joinList(features.slice(0, 3))}.`
      : kind === "site"
        ? `Done! This site features ${joinList(features.slice(0, 3))}.`
        : `Done! This app includes ${joinList(features.slice(0, 3))}.`;

  const remaining = features.slice(3, 6);
  if (!remaining.length) return intro;
  return `${intro} It also includes ${joinList(remaining)}.`;
}

export function summarizeBuildPlan(summary: string) {
  const normalized = normalizeWhitespace(summary);
  if (!normalized) return "";

  if (!looksLikeChecklist(normalized) && normalized.length <= 220) {
    return normalized;
  }

  const { kind, features } = extractFeatureHighlights(normalized);
  if (features.length === 0) {
    const fallback = trimToSentences(normalized);
    return fallback.replace(/^done!?/i, "").trim();
  }

  const intro =
    kind === "dashboard"
      ? `I'm going to build a dashboard with ${joinList(features.slice(0, 3))}.`
      : kind === "site"
        ? `I'm going to build a site with ${joinList(features.slice(0, 3))}.`
        : `I'm going to build an app with ${joinList(features.slice(0, 3))}.`;

  const remaining = features.slice(3, 5);
  if (!remaining.length) return intro;
  return `${intro} It will also include ${joinList(remaining)}.`;
}

export function buildSummaryToPoints(summary: string) {
  const normalized = normalizeWhitespace(summary);
  if (!normalized) return [];

  const points = splitSummaryPoints(normalized)
    .map(cleanBulletPoint)
    .filter((point) => point.length >= 3);

  if (points.length > 0) return points;

  return normalized
    .split(/(?<=[.!?])\s+/)
    .map(cleanBulletPoint)
    .filter((point) => point.length >= 3)
    .slice(0, 6);
}
