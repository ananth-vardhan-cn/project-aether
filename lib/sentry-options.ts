import type { BrowserOptions, EdgeOptions, NodeOptions } from "@sentry/nextjs";

function clampSampleRate(value: number) {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function parseSampleRate(rawValue: string | undefined, fallback: number) {
  const normalized = String(rawValue || "").trim();
  if (!normalized) return fallback;
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed)) return fallback;
  return clampSampleRate(parsed);
}

function getSentryDsn() {
  return (
    String(process.env.SENTRY_DSN || "").trim() ||
    String(process.env.NEXT_PUBLIC_SENTRY_DSN || "").trim()
  );
}

function getSentryEnvironment() {
  return (
    String(process.env.SENTRY_ENVIRONMENT || "").trim() ||
    String(process.env.VERCEL_ENV || "").trim() ||
    process.env.NODE_ENV ||
    "development"
  );
}

function getSentryRelease() {
  return (
    String(process.env.SENTRY_RELEASE || "").trim() ||
    String(process.env.VERCEL_GIT_COMMIT_SHA || "").trim() ||
    undefined
  );
}

type SharedSentryOptions = Pick<
  BrowserOptions,
  "dsn" | "enabled" | "environment" | "release" | "tracesSampleRate" | "enableLogs"
>;

function getSharedSentryOptions(): SharedSentryOptions {
  const dsn = getSentryDsn();
  const isProduction = process.env.NODE_ENV === "production";
  return {
    dsn,
    enabled: Boolean(dsn) && process.env.NODE_ENV !== "test",
    environment: getSentryEnvironment(),
    release: getSentryRelease(),
    tracesSampleRate: parseSampleRate(
      process.env.NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE,
      isProduction ? 0.1 : 1
    ),
    enableLogs: true,
  };
}

export function getClientSentryOptions(): BrowserOptions {
  return {
    ...getSharedSentryOptions(),
    replaysSessionSampleRate: parseSampleRate(
      process.env.NEXT_PUBLIC_SENTRY_REPLAYS_SESSION_SAMPLE_RATE,
      0
    ),
    replaysOnErrorSampleRate: parseSampleRate(
      process.env.NEXT_PUBLIC_SENTRY_REPLAYS_ON_ERROR_SAMPLE_RATE,
      1
    ),
  };
}

export function getServerSentryOptions(): NodeOptions {
  return {
    ...getSharedSentryOptions(),
  };
}

export function getEdgeSentryOptions(): EdgeOptions {
  return {
    ...getSharedSentryOptions(),
  };
}
