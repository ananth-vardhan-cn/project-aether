export type ComponentCategory =
  | "hero"
  | "section"
  | "button"
  | "card"
  | "background"
  | "header"
  | "footer"
  | "form"
  | "pricing"
  | "testimonial"
  | "other";

export type ComponentSummary = {
  id: string;
  createdBy?: string;
  authorTier?: string;
  slug: string;
  title: string;
  description: string;
  tags: string[];
  category?: ComponentCategory;
  author?: string;
  authorAvatarUrl?: string;
  premium?: boolean;
  priceCents?: number | null;
  purchaseUrl?: string | null;
  viewsCount?: number;
  remixesCount?: number;
  downloadsCount?: number;
  background?: string; // hex without leading "#"
  thumbnailFile?: string; // stored alongside the component (e.g. thumb.png)
  createdAt: string;
  updatedAt: string;
};

export type ComponentDetail = ComponentSummary & {
  code: string;
};
