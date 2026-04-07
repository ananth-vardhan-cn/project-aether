export const PRO_PLAN_TIERS = new Set(["pro", "plus", "ultra", "elite"]);

export const PLAN_MODEL_ALLOWLIST: Record<string, string[]> = {
  free: ["gemini-3-flash-preview"],
  pro: [
    "gemini-3-flash-preview",
    "gemini-3.1-pro-preview",
    // Legacy alias kept for backward compatibility with older links/selections.
    "gemini-3-pro-preview",
  ],
  plus: [
    "gemini-3-flash-preview",
    "gemini-3.1-pro-preview",
    // Legacy alias kept for backward compatibility with older links/selections.
    "gemini-3-pro-preview",
  ],
  ultra: [
    "gemini-3-flash-preview",
    "gemini-3.1-pro-preview",
    "gemini-3-pro-preview",
  ],
  elite: [
    "gemini-3-flash-preview",
    "gemini-3.1-pro-preview",
    "gemini-3-pro-preview",
  ],
};

export function normalizePlanTier(value: unknown) {
  const tier = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (tier === "hobby") return "free";
  if (tier === "max") return "plus";
  if (tier === "pro" || tier === "plus" || tier === "ultra" || tier === "elite") return tier;
  return "free";
}

export function isPaidPlanTierActive(subscriptionTier: string, subscriptionStatus: string) {
  const tier = normalizePlanTier(subscriptionTier);
  const status = String(subscriptionStatus || "").trim().toLowerCase();
  return status === "active" && PRO_PLAN_TIERS.has(tier);
}

export function resolveEffectivePlanTier(subscriptionTier: string, subscriptionStatus: string) {
  return isPaidPlanTierActive(subscriptionTier, subscriptionStatus)
    ? normalizePlanTier(subscriptionTier)
    : "free";
}

export function getAllowedModelIdsForPlan(planTier: string) {
  return [...(PLAN_MODEL_ALLOWLIST[normalizePlanTier(planTier)] || PLAN_MODEL_ALLOWLIST.free || [])];
}

export function isModelAllowedForPlan(planTier: string, modelId: string) {
  const allowed = PLAN_MODEL_ALLOWLIST[normalizePlanTier(planTier)] || PLAN_MODEL_ALLOWLIST.free;
  if (allowed.includes("*")) return true;
  return allowed.includes(String(modelId || "").trim());
}

export function getPlanModelErrorMessage(planTier: string, modelId: string) {
  const tier = normalizePlanTier(planTier);
  return `Model "${modelId}" is not available on the ${tier} plan.`;
}
