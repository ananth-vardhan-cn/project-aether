import { MarketplaceBrowser } from "@/components/marketplace-browser";
import { listMarketplaceTemplates } from "@/lib/marketplace-supabase";

export const dynamic = "force-dynamic";

export default async function MarketplacePage() {
  const items = await listMarketplaceTemplates();

  return (
    <div className="space-y-10">
      <header className="space-y-4">
        <p className="text-sm font-medium text-muted-foreground">Templates</p>
        <h1 className="text-3xl font-semibold text-foreground">
          Upload full application templates and ship them as complete packs.
        </h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Upload a zipped template pack, add up to 3 screenshots, and ship a downloadable app.
        </p>
      </header>

      <MarketplaceBrowser initialItems={items} />
    </div>
  );
}
