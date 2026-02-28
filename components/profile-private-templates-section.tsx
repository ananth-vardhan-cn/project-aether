"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Lock } from "lucide-react";
import { useAuth } from "@/aether/hooks/useAuth";
import { EngagementMetrics } from "@/components/ui/engagement-metrics";
import { isAdminEmailClient } from "@/lib/admin-access";
import type { MarketplaceTemplate } from "@/lib/marketplace-types";

type PrivateTemplatesResponse = {
  items?: MarketplaceTemplate[];
  error?: string;
};

export function ProfilePrivateTemplatesSection({ creatorId }: { creatorId: string }) {
  const { user, session } = useAuth();
  const [items, setItems] = useState<MarketplaceTemplate[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canViewPrivate = useMemo(() => {
    if (!user?.id) return false;
    if (user.id === creatorId) return true;
    return isAdminEmailClient(user.email);
  }, [creatorId, user?.email, user?.id]);

  useEffect(() => {
    if (!canViewPrivate || !session?.access_token) return;
    const controller = new AbortController();

    const run = async () => {
      setLoading(true);
      setError(null);
      try {
        const response = await fetch(
          `/api/profile/${encodeURIComponent(creatorId)}/private-templates`,
          {
            method: "GET",
            headers: { Authorization: `Bearer ${session.access_token}` },
            cache: "no-store",
            signal: controller.signal,
          }
        );
        const payload = (await response.json().catch(() => ({}))) as PrivateTemplatesResponse;
        if (!response.ok) {
          throw new Error(payload.error || "Failed to load private templates.");
        }
        if (!controller.signal.aborted) {
          setItems(Array.isArray(payload.items) ? payload.items : []);
        }
      } catch (err: unknown) {
        if (controller.signal.aborted) return;
        const message = err instanceof Error ? err.message : "Failed to load private templates.";
        setError(message);
        setItems([]);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };

    void run();
    return () => controller.abort();
  }, [canViewPrivate, creatorId, session?.access_token]);

  if (!canViewPrivate) return null;

  return (
    <section className="mt-8 rounded-2xl border border-border bg-card p-4 md:p-5">
      <div className="flex items-center gap-2">
        <span className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border bg-background text-muted-foreground">
          <Lock className="size-4" />
        </span>
        <div>
          <h3 className="text-lg font-semibold text-foreground">Private Templates</h3>
          <p className="text-xs text-muted-foreground">Only visible to you and admins.</p>
        </div>
      </div>

      <div className="mt-4">
        {loading ? (
          <p className="text-sm text-muted-foreground">Loading private templates...</p>
        ) : error ? (
          <p className="text-sm text-destructive">{error}</p>
        ) : items.length ? (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {items.map((entry) => (
              <PrivateTemplateCard key={entry.id} entry={entry} />
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No private templates yet.</p>
        )}
      </div>
    </section>
  );
}

function PrivateTemplateCard({ entry }: { entry: MarketplaceTemplate }) {
  const imagePath = entry.coverImage || entry.screenshots?.[0] || "";
  const imageSrc = imagePath
    ? `/api/marketplace/${encodeURIComponent(entry.slug)}/media/${encodeURIComponent(imagePath)}`
    : null;
  const author = entry.author?.trim() || "Unknown";
  const authorInitial = author.slice(0, 1).toUpperCase();

  return (
    <Link
      href={`/marketplace/${encodeURIComponent(entry.slug)}`}
      className="group block cursor-pointer space-y-3 focus-visible:outline-none"
    >
      <div className="relative aspect-[16/10] overflow-hidden rounded-2xl border border-border/70 bg-muted shadow-sm transition duration-300 group-hover:-translate-y-0.5 group-hover:shadow-lg">
        {imageSrc ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={imageSrc}
            alt={`${entry.name} preview`}
            loading="lazy"
            className="h-full w-full object-cover object-top transition duration-300 group-hover:scale-[1.02]"
          />
        ) : (
          <div className="grid h-full w-full place-items-center px-4 text-center text-sm font-medium text-muted-foreground">
            Add cover image
          </div>
        )}
      </div>

      <div className="space-y-2 px-4">
        <div className="flex items-start justify-between gap-3">
          <h3 className="min-w-0 line-clamp-1 text-xl font-semibold leading-tight tracking-tight">
            {entry.name}
          </h3>
          <div className="flex items-center gap-2">
            <span className="inline-flex shrink-0 rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold text-muted-foreground">
              Private
            </span>
            {entry.premium ? (
              <span className="inline-flex shrink-0 rounded-full bg-lime-300 px-2.5 py-0.5 text-xs font-semibold text-black shadow-sm">
                PRO
              </span>
            ) : null}
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
          <div className="flex min-w-0 items-center gap-2 text-xs">
            <span className="text-muted-foreground">by</span>
            {entry.authorAvatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={entry.authorAvatarUrl}
                alt={author}
                className="h-5 w-5 rounded-full object-cover"
                referrerPolicy="no-referrer"
                loading="lazy"
              />
            ) : (
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-muted text-[10px] font-semibold text-foreground">
                {authorInitial}
              </span>
            )}
            <span className="truncate text-sm font-normal text-muted-foreground">
              {author}
            </span>
          </div>

          <EngagementMetrics
            views={entry.viewsCount}
            remixes={entry.remixesCount}
            tone="default"
          />
        </div>
      </div>
    </Link>
  );
}
