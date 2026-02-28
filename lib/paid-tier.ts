function asString(value: unknown) {
  return typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim();
}

function normalize(value: unknown) {
  return asString(value).toLowerCase();
}

export function resolvePaidTier(tier: unknown, status?: unknown) {
  const normalizedTier = normalize(tier);
  if (!normalizedTier || normalizedTier === "free" || normalizedTier === "none") {
    return null;
  }

  const normalizedStatus = normalize(status);
  if (normalizedStatus && normalizedStatus !== "active" && normalizedStatus !== "trialing") {
    return null;
  }

  return normalizedTier;
}

export function formatPaidTierLabel(tier: unknown) {
  const normalizedTier = normalize(tier);
  if (!normalizedTier) return "";
  return normalizedTier
    .split(/[\s_-]+/g)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}
