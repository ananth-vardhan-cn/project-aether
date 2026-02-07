export type MarketplaceTemplate = {
  id: string;
  slug: string;
  name: string;
  description?: string;
  author?: string;
  authorAvatarUrl?: string;
  premium?: boolean;
  priceCents?: number | null;
  purchaseUrl?: string | null;
  viewsCount?: number;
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
