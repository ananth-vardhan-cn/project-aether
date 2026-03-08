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

export const COMPONENT_CATEGORY_OPTIONS = [
  { value: "hero", label: "Hero" },
  { value: "section", label: "Section" },
  { value: "button", label: "Button" },
  { value: "card", label: "Card" },
  { value: "background", label: "Background" },
  { value: "header", label: "Header" },
  { value: "footer", label: "Footer" },
  { value: "form", label: "Form" },
  { value: "pricing", label: "Pricing" },
  { value: "testimonial", label: "Testimonial" },
  { value: "other", label: "Other" },
] as const satisfies ReadonlyArray<{ value: ComponentCategory; label: string }>;

const COMPONENT_CATEGORY_SET = new Set<ComponentCategory>(
  COMPONENT_CATEGORY_OPTIONS.map((option) => option.value)
);

export function isComponentCategory(value: unknown): value is ComponentCategory {
  return typeof value === "string" && COMPONENT_CATEGORY_SET.has(value as ComponentCategory);
}

export function normalizeComponentCategory(value: unknown): ComponentCategory {
  const normalized = String(value || "").trim().toLowerCase();
  return isComponentCategory(normalized) ? normalized : "other";
}

export function formatComponentCategoryLabel(value?: ComponentCategory | string | null) {
  const normalized = normalizeComponentCategory(value);
  return COMPONENT_CATEGORY_OPTIONS.find((option) => option.value === normalized)?.label || "Other";
}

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
  backgroundKind?: "unicornstudio" | "video";
  background?: string; // hex without leading "#"
  thumbnailFile?: string; // stored alongside the component (e.g. thumb.png)
  createdAt: string;
  updatedAt: string;
};

export type ComponentDetail = ComponentSummary & {
  code: string;
};
