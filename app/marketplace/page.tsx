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
    <MarketplaceBrowser
      initialItems={items}
      initialHasMore={hasMore}
      initialQuery={initialQuery}
    />
  );
}
