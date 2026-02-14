import { ComponentsBrowser } from "@/components/components-browser";
import { listComponentsSupabase } from "@/lib/components-supabase";

export const dynamic = "force-dynamic";

type ComponentsPageProps = {
  searchParams?: Promise<{
    q?: string;
  }>;
};

export default async function ComponentsPage({ searchParams }: ComponentsPageProps) {
  const params = (await searchParams) || {};
  const initialQuery = String(params.q || "").trim();

  const { items, hasMore } = await listComponentsSupabase({
    page: 1,
    limit: 30,
    q: initialQuery,
  });

  return (
    <ComponentsBrowser
      initialItems={items}
      initialHasMore={hasMore}
      initialQuery={initialQuery}
    />
  );
}
