import disposableEmailDomains from "disposable-email-domains/index.json";
import disposableWildcardDomains from "disposable-email-domains/wildcard.json";

const EXACT_DISPOSABLE_EMAIL_DOMAINS = new Set(
  (disposableEmailDomains as string[])
    .map((entry) => String(entry || "").trim().toLowerCase())
    .filter(Boolean)
);

const WILDCARD_DISPOSABLE_EMAIL_DOMAINS = (disposableWildcardDomains as string[])
  .map((entry) => String(entry || "").trim().toLowerCase())
  .filter(Boolean);

export const DISPOSABLE_EMAIL_SIGNUP_ERROR =
  "Please use a real email address. Disposable email services aren't supported.";

export function normalizeEmailAddress(email: string) {
  return String(email || "").trim().toLowerCase();
}

export function getEmailDomain(value: string) {
  const normalized = normalizeEmailAddress(value);
  if (!normalized) return "";
  const atIndex = normalized.lastIndexOf("@");
  const domain = atIndex >= 0 ? normalized.slice(atIndex + 1) : normalized;
  return domain.trim().toLowerCase();
}

export function isDisposableEmailDomain(value: string) {
  const domain = getEmailDomain(value);
  if (!domain) return false;
  if (EXACT_DISPOSABLE_EMAIL_DOMAINS.has(domain)) return true;

  return WILDCARD_DISPOSABLE_EMAIL_DOMAINS.some(
    (wildcardDomain) =>
      domain === wildcardDomain || domain.endsWith(`.${wildcardDomain}`)
  );
}

export function getDisposableEmailSignupError(email: string) {
  return isDisposableEmailDomain(email) ? DISPOSABLE_EMAIL_SIGNUP_ERROR : null;
}
