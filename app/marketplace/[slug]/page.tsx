import { notFound } from "next/navigation";
import { MarketplaceTemplateViewer } from "@/components/marketplace-template-viewer";
import { formatBytes } from "@/lib/format-bytes";
import { getMarketplaceTemplateBySlug } from "@/lib/marketplace-supabase";

export const dynamic = "force-dynamic";

type MarketplaceDetailPageProps = {
  params: Promise<{ slug: string }>;
};

export default async function MarketplaceDetailPage({
  params,
}: MarketplaceDetailPageProps) {
  const { slug } = await params;
  const template = await getMarketplaceTemplateBySlug(slug);

  if (!template) {
    notFound();
  }

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <p className="text-sm font-medium text-muted-foreground">Templates</p>
        <h1 className="text-3xl font-semibold text-foreground">
          {template.name}
        </h1>
        <p className="text-sm text-muted-foreground">
          {template.description || "No description provided yet."}
        </p>
        <div className="flex flex-wrap gap-2">
          <span className="rounded-full bg-muted px-3 py-1 text-xs text-muted-foreground">
            {template.fileCount} files
          </span>
          <span className="rounded-full bg-muted px-3 py-1 text-xs text-muted-foreground">
            {formatBytes(template.sizeBytes)}
          </span>
          {typeof template.viewsCount === "number" ? (
            <span className="rounded-full bg-muted px-3 py-1 text-xs text-muted-foreground">
              {formatCount(template.viewsCount)} views
            </span>
          ) : null}
          {typeof template.downloadsCount === "number" ? (
            <span className="rounded-full bg-muted px-3 py-1 text-xs text-muted-foreground">
              {formatCount(template.downloadsCount)} downloads
            </span>
          ) : null}
          <span className="rounded-full bg-muted px-3 py-1 text-xs text-muted-foreground">
            Updated {formatDate(template.updatedAt)}
          </span>
        </div>
      </div>

      <MarketplaceTemplateViewer slug={template.slug} entryPath={template.entryPath} />
    </div>
  );
}

const formatDate = (value: string) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "recently";
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
};

const formatCount = (value: number) =>
  new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);
