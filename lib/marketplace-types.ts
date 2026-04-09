export type TemplateCategory =
  | "web"
  | "saas"
  | "dashboard"
  | "agency"
  | "portfolio"
  | "ecommerce"
  | "finance"
  | "technology"
  | "content"
  | "other";

export const TEMPLATE_CATEGORY_OPTIONS = [
  { value: "web", label: "Web" },
  { value: "saas", label: "SaaS" },
  { value: "dashboard", label: "Dashboard" },
  { value: "agency", label: "Agency" },
  { value: "portfolio", label: "Portfolio" },
  { value: "ecommerce", label: "Ecommerce" },
  { value: "finance", label: "Finance" },
  { value: "technology", label: "Technology" },
  { value: "content", label: "Content" },
  { value: "other", label: "Other" },
] as const satisfies ReadonlyArray<{ value: TemplateCategory; label: string }>;

const TEMPLATE_CATEGORY_SET = new Set<TemplateCategory>(
  TEMPLATE_CATEGORY_OPTIONS.map((option) => option.value)
);

export function isTemplateCategory(value: unknown): value is TemplateCategory {
  return typeof value === "string" && TEMPLATE_CATEGORY_SET.has(value as TemplateCategory);
}

export function normalizeTemplateCategory(value: unknown): TemplateCategory {
  const normalized = String(value || "").trim().toLowerCase();
  return isTemplateCategory(normalized) ? normalized : "other";
}

export function formatTemplateCategoryLabel(value?: TemplateCategory | string | null) {
  const normalized = normalizeTemplateCategory(value);
  return TEMPLATE_CATEGORY_OPTIONS.find((option) => option.value === normalized)?.label || "Other";
}

export function inferTemplateCategory(args: {
  title?: string;
  summary?: string;
  keyFeatures?: string[];
  tags?: string[];
}): TemplateCategory {
  const context = [
    args.title || "",
    args.summary || "",
    ...(args.keyFeatures || []),
    ...(args.tags || []),
  ].join(" ").toLowerCase();
  const has = (pattern: RegExp) => pattern.test(context);

  if (has(/ecommerce|shop|store|checkout|product catalog|cart/)) return "ecommerce";
  if (has(/dashboard|analytics|admin panel|metrics|reporting/)) return "dashboard";
  if (has(/agency|marketing|social media|brand|campaign/)) return "agency";
  if (has(/portfolio|creative|designer|studio|showcase/)) return "portfolio";
  if (has(/saas|subscription|onboarding|pricing|product-led/)) return "saas";
  if (has(/finance|fintech|payments|banking|revenue/)) return "finance";
  if (has(/devtools|developer|api|infrastructure|ci\/cd|technology/)) return "technology";
  if (has(/blog|documentation|knowledge base|content/)) return "content";
  if (has(/website|landing page|marketing site|company site|homepage/)) return "web";

  return "other";
}

export type TemplatePageMeta = {
  name: string;
  slug: string;
};

export type TemplateDetailSnapshot = {
  summary: string;
  keyFeatures: string[];
  useCase: string;
  creatorNote: string;
  tags: string[];
  pages: TemplatePageMeta[];
};

export type MarketplaceTemplate = {
  id: string;
  createdBy?: string;
  sourceProjectId?: string;
  authorTier?: string;
  slug: string;
  name: string;
  category?: TemplateCategory;
  description?: string;
  richDescription?: string;
  author?: string;
  authorAvatarUrl?: string;
  premium?: boolean;
  priceCents?: number | null;
  purchaseUrl?: string | null;
  isPrivate?: boolean;
  includeWatermark?: boolean;
  shareSourceCode?: boolean;
  publishSlug?: string | null;
  seoPageSlug?: string | null;
  detailSnapshot?: TemplateDetailSnapshot;
  pages?: TemplatePageMeta[];
  viewsCount?: number;
  remixesCount?: number;
  downloadsCount?: number;
  createdAt: string;
  updatedAt: string;
  fileCount: number;
  sizeBytes: number;
  entryPath?: string;
  coverImage?: string;
  screenshots?: string[];
};

export type TemplateFileEntry = {
  path: string;
  size: number;
  extension: string;
  type: "text" | "binary";
};

export type TemplateManifest = {
  slug: string;
  entryPath?: string;
  files: TemplateFileEntry[];
};
