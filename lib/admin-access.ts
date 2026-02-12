const ADMIN_EMAILS_ENV = process.env.AETHER_ADMIN_EMAILS;
const PUBLIC_ADMIN_EMAILS_ENV = process.env.NEXT_PUBLIC_AETHER_ADMIN_EMAILS;

function normalizeEmail(value: unknown) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function parseEmailList(value: unknown) {
  const raw = typeof value === "string" ? value : "";
  return new Set(
    raw
      .split(",")
      .map((entry) => normalizeEmail(entry))
      .filter(Boolean)
  );
}

const serverAdminEmails = parseEmailList(ADMIN_EMAILS_ENV || PUBLIC_ADMIN_EMAILS_ENV);
const clientAdminEmails = parseEmailList(PUBLIC_ADMIN_EMAILS_ENV);

export function isAdminEmailServer(email: unknown) {
  const normalized = normalizeEmail(email);
  if (!normalized || serverAdminEmails.size === 0) return false;
  return serverAdminEmails.has(normalized);
}

export function isAdminEmailClient(email: unknown) {
  const normalized = normalizeEmail(email);
  if (!normalized || clientAdminEmails.size === 0) return false;
  return clientAdminEmails.has(normalized);
}

