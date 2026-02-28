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
  authorTier?: string;
  slug: string;
  name: string;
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
