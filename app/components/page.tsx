import { ComponentsBrowser } from "@/components/components-browser";
import type { ComponentCategory } from "@/lib/components-types";
import { listComponentsSupabase } from "@/lib/components-supabase";

export const dynamic = "force-dynamic";

type ComponentsPageProps = {
  searchParams?: Promise<{
    q?: string;
    category?: string;
  }>;
};

const ALLOWED_CATEGORIES: Array<ComponentCategory | "all"> = [
  "all",
  "hero",
  "section",
  "button",
  "card",
  "background",
  "header",
  "footer",
  "form",
  "pricing",
  "testimonial",
  "other",
];

export default async function ComponentsPage({ searchParams }: ComponentsPageProps) {
  const params = (await searchParams) || {};
  const initialQuery = String(params.q || "").trim();
  const rawCategory = String(params.category || "all").trim().toLowerCase() as ComponentCategory | "all";
  const initialCategory = ALLOWED_CATEGORIES.includes(rawCategory) ? rawCategory : "all";

  const { items, hasMore } = await listComponentsSupabase({
    page: 1,
    limit: 30,
    q: initialQuery,
    category: initialCategory,
  });

  return (
    <ComponentsBrowser
      initialItems={items}
      initialHasMore={hasMore}
      initialQuery={initialQuery}
      initialCategory={initialCategory}
    />
  );
}
