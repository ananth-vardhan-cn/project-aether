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
    <section className="components-page relative isolate">
      <div
        aria-hidden="true"
        className="components-page__ambient pointer-events-none absolute inset-0 overflow-hidden"
      >
        <div className="components-page__orb components-page__orb--1" />
        <div className="components-page__orb components-page__orb--2" />
      </div>

      <div className="components-page__content">
        <ComponentsBrowser
          initialItems={items}
          initialHasMore={hasMore}
          initialQuery={initialQuery}
        />
      </div>
    </section>
  );
}
