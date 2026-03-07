"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { ComponentDetailView } from "@/components/component-detail-view";
import { Button } from "@/components/ui/button";
import type { ComponentDetail, ComponentSummary } from "@/lib/components-types";

export default function ComponentDetailPage() {
  const params = useParams<{ slug?: string | string[] }>();
  const slug = useMemo(() => {
    const raw = params?.slug;
    if (Array.isArray(raw)) return raw[0] || "";
    return raw || "";
  }, [params?.slug]);

  const [item, setItem] = useState<ComponentDetail | null>(null);
  const [moreFromCreator, setMoreFromCreator] = useState<ComponentSummary[]>([]);
  const [relatedComponents, setRelatedComponents] = useState<ComponentSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!slug) return;

    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/components/${encodeURIComponent(slug)}/summary`, { cache: "no-store" });
        const body = (await res.json().catch(() => null)) as null | {
          item?: ComponentSummary;
          moreFromCreator?: ComponentSummary[];
          relatedComponents?: ComponentSummary[];
          error?: string;
        };
        if (!res.ok) throw new Error(body?.error || "Unable to load component.");
        if (!body?.item) throw new Error("Not found.");
        if (!active) return;
        setItem({ ...(body.item as ComponentSummary), code: "" });
        setMoreFromCreator(Array.isArray(body.moreFromCreator) ? body.moreFromCreator : []);
        setRelatedComponents(Array.isArray(body.relatedComponents) ? body.relatedComponents : []);
        // Best-effort view counter.
        void fetch(`/api/components/${encodeURIComponent(slug)}/view`, {
          method: "POST",
          cache: "no-store",
          keepalive: true,
        }).catch(() => {});
      } catch (err: unknown) {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Unable to load component.");
        setItem(null);
        setMoreFromCreator([]);
        setRelatedComponents([]);
      } finally {
        if (active) setLoading(false);
      }
    };

    load().catch(() => {});
    return () => {
      active = false;
    };
  }, [slug]);

  if (loading) {
    return (
      <div className="components-detail-page components-detail-state rounded-2xl border border-border bg-card p-8 text-sm text-muted-foreground">
        Loading component...
      </div>
    );
  }

  if (error) {
    return (
      <div className="components-detail-page components-detail-state rounded-2xl border border-border bg-card p-8 space-y-4">
        <div className="text-sm font-semibold text-foreground">Unable to load component</div>
        <div className="text-sm text-muted-foreground">{error}</div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" className="rounded-full">
            <Link href="/components">Back</Link>
          </Button>
        </div>
      </div>
    );
  }

  if (!item) {
    return (
      <div className="components-detail-page components-detail-state rounded-2xl border border-border bg-card p-8 text-sm text-muted-foreground">
        Not found.
      </div>
    );
  }

  return (
    <ComponentDetailView
      item={item}
      moreFromCreator={moreFromCreator}
      relatedComponents={relatedComponents}
    />
  );
}
