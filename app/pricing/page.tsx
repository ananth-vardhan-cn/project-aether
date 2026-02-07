import { PricingPlans } from "@/components/pricing-plans";
import { PricingStatus } from "@/components/pricing-status";

export const dynamic = "force-dynamic";

export default function PricingPage() {
  return (
    <div className="mx-auto w-full max-w-[1100px] px-4 py-10 sm:px-6">
      <div className="flex flex-col gap-4">
        <p className="text-xs font-semibold tracking-wide text-muted-foreground">PRICING</p>
        <h1 className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
          Unlock Pro components and templates
        </h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Preview is available to everyone. Pro unlocks the source code and downloads for premium marketplace items.
        </p>

        <PricingStatus />
      </div>

      <PricingPlans />
    </div>
  );
}
