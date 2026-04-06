import type {
  MarketplaceTemplate,
  TemplateDetailSnapshot,
  TemplatePageMeta,
} from "@/lib/marketplace-types";

export const TEMPLATE_DETAIL_FAQS = [
  {
    question: "What happens when I use this template?",
    answer:
      "Badger creates a new project in Studio from the template, then opens that copy so you can keep editing it.",
  },
  {
    question: "Do I need to sign in to remix it?",
    answer:
      "Yes. Free templates can be remixed after signing in. Pro templates also require active Pro access before the remix action is enabled.",
  },
  {
    question: "Can I customize the remixed site?",
    answer:
      "Yes. Once it opens in Studio, you can edit copy, layout, images, files, and page content before publishing or exporting.",
  },
  {
    question: "Will the original template be affected?",
    answer:
      "No. Remixing creates your own project copy and leaves the marketplace listing and source template unchanged.",
  },
  {
    question: "Why can some templates not be remixed?",
    answer:
      "Creators can disable source remixing, and Pro templates require plan access. If a template is private or source sharing is disabled, Badger blocks the remix.",
  },
  {
    question: "Can I publish or export the result?",
    answer:
      "Yes. After remixing, Studio gives you the available Publish and Export controls for that project, including HTML or ZIP export where available.",
  },
] as const;

type BuildTemplateDetailArgs = {
  title: string;
  seoDescription?: string;
  seoKeywords?: string;
  buildSummary?: string;
  pages: TemplatePageMeta[];
};

const MAX_FEATURES = 5;
const MAX_TAGS = 8;

function asString(value: unknown) {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

function normalizeText(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

function sentenceCase(value: string) {
  const normalized = normalizeText(value);
  if (!normalized) return "";
  return normalized.charAt(0).toUpperCase() + normalized.slice(1);
}

function cleanBulletLine(value: string) {
  const withoutPrefix = value
    .replace(/^(?:[-*\u2022]|\d+\.)\s*/, "")
    .replace(/`/g, "")
    .replace(/\*\*/g, "");
  const normalized = normalizeText(withoutPrefix);
  if (!normalized) return "";
  const [head, ...rest] = normalized.split(":");
  if (rest.length === 0) return sentenceCase(normalized);
  const heading = sentenceCase(head);
  const detail = sentenceCase(rest.join(":"));
  if (!detail) return heading;
  return `${heading}: ${detail}`;
}

function uniqueStrings(values: string[]) {
  const seen = new Set<string>();
  const output: string[] = [];
  values.forEach((value) => {
    const normalized = normalizeText(value);
    if (!normalized) return;
    const key = normalized.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    output.push(normalized);
  });
  return output;
}

function findBuildSummarySentences(buildSummary: string) {
  const lines = buildSummary
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const normalizedLines = lines.map((line) => normalizeText(line));
  const bulletLines = lines
    .filter((line) => /^(?:[-*\u2022]|\d+\.)\s+/.test(line))
    .map(cleanBulletLine)
    .filter((line) => line.length >= 14);
  const paragraphLine =
    normalizedLines.find((line) => {
      if (!line || line.length < 40) return false;
      if (/^(?:done!?|key design decisions|summary|details|sections added)[:\s-]/i.test(line)) return false;
      if (/^(?:[-*\u2022]|\d+\.)\s+/.test(line)) return false;
      return true;
    }) || "";

  const useCaseLine =
    normalizedLines
      .map((line) => line.replace(/^(?:[-*\u2022]|\d+\.)\s*/, ""))
      .find((line) => /^use case[:\s-]/i.test(line))
      ?.replace(/^use case[:\s-]*/i, "")
      .trim() || "";

  return {
    bulletLines,
    paragraphLine,
    useCaseLine,
  };
}

function isPromptLikeSentence(value: string) {
  const line = normalizeText(value).toLowerCase();
  if (!line) return true;
  if (line.length < 30) return true;
  if (line.length > 280) return true;
  if (/^(build|create|make|generate|design|develop)\b/.test(line)) return true;
  if (/(please|for me|i want|i need|can you)\b/.test(line)) return true;
  if (/^(a|an)\s+(website|app|landing page)\s+for\b/.test(line)) return true;
  if (/prompt|instruction|task|request/.test(line)) return true;
  return false;
}

function parseTemplateTagsFromKeywords(keywords: string) {
  const raw = keywords
    .split(/[,|]/g)
    .map((entry) => normalizeText(entry))
    .filter(Boolean);

  return uniqueStrings(raw)
    .map((tag) => tag.replace(/^#/, "").slice(0, 32))
    .filter(Boolean)
    .slice(0, MAX_TAGS);
}

function inferAudienceAndOutcome(args: {
  title: string;
  tags: string[];
  keyFeatures: string[];
  pagesCount: number;
}) {
  const context = `${args.title} ${args.tags.join(" ")} ${args.keyFeatures.join(" ")}`.toLowerCase();
  const has = (pattern: RegExp) => pattern.test(context);

  let audience = "founders and product teams";
  if (has(/agency|social|marketing|brand|creator/)) {
    audience = "agencies, creators, and marketing teams";
  } else if (has(/saas|startup|devtools|technology|api|engineering|developer/)) {
    audience = "SaaS and devtools teams";
  } else if (has(/finance|fintech|subscription|analytics|dashboard/)) {
    audience = "finance and operations teams";
  } else if (has(/ecommerce|shop|store|product catalog/)) {
    audience = "ecommerce brands and growth teams";
  } else if (has(/portfolio|creative|designer|studio/)) {
    audience = "designers, studios, and creative teams";
  }

  let productType = "marketing site";
  if (has(/dashboard|admin panel|analytics/)) {
    productType = "dashboard experience";
  } else if (has(/landing page|hero|cta/)) {
    productType = "conversion-focused landing page";
  } else if (args.pagesCount > 1) {
    productType = "multi-page website";
  }

  let outcome =
    "launch a polished product presence quickly without rebuilding core sections from scratch";
  if (has(/lead|email capture|cta|conversion/)) {
    outcome =
      "turn traffic into qualified leads with clear messaging, trust cues, and conversion-oriented CTAs";
  } else if (has(/analytics|renewal|metrics|insight|reporting/)) {
    outcome =
      "present complex product value clearly so users understand insights and act faster";
  } else if (has(/integration|security|compliance|infrastructure|ci\/cd/)) {
    outcome =
      "communicate technical credibility and product depth while staying easy for prospects to scan";
  }

  return { audience, productType, outcome };
}

function normalizePages(pages: TemplatePageMeta[]) {
  const seen = new Set<string>();
  const normalized: TemplatePageMeta[] = [];
  pages.forEach((page) => {
    const slug = normalizeText(asString(page.slug).toLowerCase());
    if (!slug || seen.has(slug)) return;
    seen.add(slug);
    normalized.push({
      slug,
      name: normalizeText(asString(page.name)) || slug,
    });
  });
  if (!normalized.length) {
    normalized.push({ slug: "home", name: "Home" });
  }
  return normalized;
}

export function buildTemplateDetailSnapshot(args: BuildTemplateDetailArgs): TemplateDetailSnapshot {
  const title = normalizeText(args.title) || "Template";
  const seoDescription = normalizeText(args.seoDescription || "");
  const buildSummary = asString(args.buildSummary || "");
  const parsed = findBuildSummarySentences(buildSummary);
  const pages = normalizePages(args.pages);
  const tags = parseTemplateTagsFromKeywords(args.seoKeywords || "");

  const featureCandidates = parsed.bulletLines.length
    ? parsed.bulletLines
    : [
        "Clean section structure for fast editing",
        "Responsive layout optimized for desktop and mobile",
        "Reusable content blocks for scalable updates",
        "Focused visual hierarchy for readability",
      ];
  const keyFeatures = uniqueStrings(featureCandidates).slice(0, MAX_FEATURES);
  const inferred = inferAudienceAndOutcome({
    title,
    tags,
    keyFeatures,
    pagesCount: pages.length,
  });

  const featureSummary = keyFeatures.slice(0, 2).join(" and ");
  const headlineSummary = `A modern ${inferred.productType} template for ${inferred.audience}.`;
  const cleanedParagraph =
    parsed.paragraphLine && !isPromptLikeSentence(parsed.paragraphLine)
      ? parsed.paragraphLine
      : "";
  const summary =
    seoDescription ||
    cleanedParagraph ||
    (featureSummary
      ? `${headlineSummary} It features ${featureSummary.toLowerCase()}.`
      : `${headlineSummary} It is designed to ${inferred.outcome}.`);

  const useCase =
    normalizeText(parsed.useCaseLine) ||
    `Ideal for ${inferred.audience} who need a ${inferred.productType} to ${inferred.outcome}.`;

  const creatorNote =
    keyFeatures.length > 0
      ? `Built in Badger Studio with emphasis on ${keyFeatures[0].toLowerCase()}.`
      : `Built in Badger Studio for teams that need a production-ready starting point with ${pages.length > 1 ? "multi-page coverage" : "focused page structure"}.`;

  return {
    summary,
    keyFeatures,
    useCase,
    creatorNote,
    tags,
    pages,
  };
}

export function coerceTemplateDetailSnapshot(value: unknown): TemplateDetailSnapshot | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const pagesValue = Array.isArray(row.pages) ? row.pages : [];
  const pages = normalizePages(
    pagesValue.map((entry) => {
      const page = (entry || {}) as Record<string, unknown>;
      return {
        name: asString(page.name),
        slug: asString(page.slug),
      };
    })
  );
  const tags = Array.isArray(row.tags)
    ? uniqueStrings(row.tags.map((entry) => asString(entry)).filter(Boolean)).slice(0, MAX_TAGS)
    : [];
  const keyFeatures = Array.isArray(row.keyFeatures)
    ? uniqueStrings(row.keyFeatures.map((entry) => asString(entry)).filter(Boolean)).slice(0, MAX_FEATURES)
    : [];

  const summary = normalizeText(asString(row.summary));
  const useCase = normalizeText(asString(row.useCase));
  const creatorNote = normalizeText(asString(row.creatorNote));
  if (!summary && !useCase && !creatorNote && keyFeatures.length === 0 && tags.length === 0) {
    return null;
  }

  return {
    summary,
    keyFeatures,
    useCase,
    creatorNote,
    tags,
    pages,
  };
}

export function resolveTemplateDetailSnapshot(template: MarketplaceTemplate) {
  const fromRow = coerceTemplateDetailSnapshot(template.detailSnapshot);
  if (fromRow) {
    return {
      ...fromRow,
      pages: normalizePages(fromRow.pages.length ? fromRow.pages : template.pages || []),
    };
  }
  return buildTemplateDetailSnapshot({
    title: template.name,
    seoDescription: template.description,
    seoKeywords: "",
    buildSummary: template.richDescription || template.description || "",
    pages: template.pages || [{ name: "Home", slug: template.seoPageSlug || "home" }],
  });
}
