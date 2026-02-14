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
      className="group block overflow-hidden rounded-2xl border border-border bg-card transition hover:-translate-y-0.5 hover:shadow-md"
    >
      <div className="relative aspect-[16/10] overflow-hidden bg-muted">
        {imageSrc ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={imageSrc}
            alt={`${entry.name} preview`}
            loading="lazy"
            className="h-full w-full object-cover object-top transition duration-300 group-hover:scale-[1.02]"
          />
        ) : (
          <div className="grid h-full w-full place-items-center text-sm text-muted-foreground">
            No cover image
          </div>
        )}

        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/45 to-transparent" />
        <span className="absolute left-2 top-2 rounded-full border border-white/20 bg-black/55 px-2 py-0.5 text-[11px] font-semibold text-white">
          Private
        </span>
        {entry.premium ? (
          <span className="absolute right-2 top-2 rounded-full border border-white/20 bg-black/55 px-2 py-0.5 text-[11px] font-semibold text-white">
            PRO
          </span>
        ) : null}
      </div>

      <div className="space-y-2.5 px-3 py-3">
        <h3 className="line-clamp-1 text-sm font-semibold text-foreground md:text-base">
          {entry.name}
        </h3>

        <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
          <div className="flex min-w-0 items-center gap-2">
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
            <span className="truncate">{author}</span>
          </div>

          <EngagementMetrics
            views={entry.viewsCount}
            remixes={entry.remixesCount}
            tone="default"
            className="gap-2 text-[11px]"
          />
        </div>
      </div>
    </Link>
  );
}
