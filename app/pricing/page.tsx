import Link from "next/link";

import { Button } from "@/components/ui/button";
import { PricingStatus } from "@/components/pricing-status";

export const dynamic = "force-dynamic";

export default function PricingPage() {
  return (
    <div className="mx-auto w-full max-w-[1100px] px-4 py-10 sm:px-6">
      <div className="flex flex-col gap-4">
        <p className="text-xs font-semibold tracking-wide text-muted-foreground">
          PRICING
        </p>
        <h1 className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
          Unlock Pro components and templates
        </h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Preview is available to everyone. Pro unlocks the source code and downloads
          for premium marketplace items.
        </p>

        <PricingStatus />
      </div>

      <div className="mt-10 grid gap-6 md:grid-cols-2">
        <div className="rounded-2xl border border-border bg-card p-6 shadow-sm">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-foreground">Free</p>
              <p className="mt-1 text-xs text-muted-foreground">
                For exploring and previewing.
              </p>
            </div>
            <p className="text-sm font-semibold text-foreground">$0</p>
          </div>

          <ul className="mt-6 space-y-2 text-sm text-muted-foreground">
            <li>- Preview premium templates/components</li>
            <li>- Upload your own templates/components</li>
            <li>- BYOK AI generation (your keys)</li>
          </ul>

          <div className="mt-6">
            <Button asChild variant="outline" className="w-full rounded-full">
              <Link href="/studio">Start building</Link>
            </Button>
          </div>
        </div>

        <div className="rounded-2xl border border-border bg-card p-6 shadow-sm">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-foreground">Pro</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Unlock premium source code + downloads.
              </p>
            </div>
            <p className="text-sm font-semibold text-foreground">Coming soon</p>
          </div>

          <ul className="mt-6 space-y-2 text-sm text-muted-foreground">
            <li>- View premium template source</li>
            <li>- Download premium template zips</li>
            <li>- View and copy premium component code</li>
          </ul>

          <div className="mt-6 space-y-2">
            <Button className="w-full rounded-full" disabled>
              Upgrade to Pro
            </Button>
            <p className="text-center text-xs text-muted-foreground">
              Payments aren’t wired yet. For now, set{" "}
              <code className="rounded bg-muted px-1 py-0.5">
                profiles.subscription_status=active
              </code>{" "}
              and{" "}
              <code className="rounded bg-muted px-1 py-0.5">
                profiles.subscription_tier=pro
              </code>
              .
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

