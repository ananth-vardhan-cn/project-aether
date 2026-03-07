import { MarketplaceBrowser } from "@/components/marketplace-browser";
import { listMarketplaceTemplates } from "@/lib/marketplace-supabase";

export const dynamic = "force-dynamic";

type MarketplacePageProps = {
  searchParams?: Promise<{
    q?: string;
  }>;
};

export default async function MarketplacePage({ searchParams }: MarketplacePageProps) {
  const params = (await searchParams) || {};
  const initialQuery = String(params.q || "").trim();
  const { items, hasMore } = await listMarketplaceTemplates({
    page: 1,
    limit: 24,
    q: initialQuery,
  });

  return (
    <section className="marketplace-page relative isolate">
      <div
        aria-hidden="true"
        className="marketplace-page__ambient pointer-events-none absolute inset-0 overflow-hidden"
      >
        <div className="marketplace-page__orb marketplace-page__orb--1" />
        <div className="marketplace-page__orb marketplace-page__orb--2" />
      </div>

      <div className="marketplace-page__container">
        <div className="marketplace-page__content">
          <MarketplaceBrowser
            initialItems={items}
            initialHasMore={hasMore}
            initialQuery={initialQuery}
          />
        </div>
      </div>
    </section>
  );
}
