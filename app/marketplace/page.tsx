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
    <div className="space-y-10">
      <header className="space-y-4">
        <p className="text-sm font-medium text-muted-foreground">Templates</p>
        <h1 className="text-3xl font-semibold text-foreground">
          Upload HTML templates and ship them as reusable pages.
        </h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Upload a single HTML file, add screenshots, and ship a downloadable package.
        </p>
      </header>

      <MarketplaceBrowser
        initialItems={items}
        initialHasMore={hasMore}
        initialQuery={initialQuery}
      />
    </div>
  );
}
