import { ComponentsBrowser } from "@/components/components-browser";
import { listComponentsSupabase } from "@/lib/components-supabase";

export const dynamic = "force-dynamic";

export default async function ComponentsPage() {
  const { items, hasMore } = await listComponentsSupabase({ page: 1, limit: 30 });

  return (
    <ComponentsBrowser initialItems={items} initialHasMore={hasMore} />
  );
}
