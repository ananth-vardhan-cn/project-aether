"use client";

import posthog from "posthog-js";

type PostHogProperties = Record<string, string | number | boolean | null | undefined>;

declare global {
  interface Window {
    __AETHER_POSTHOG_INITIALIZED__?: boolean;
  }
}

const posthogKey = String(process.env.NEXT_PUBLIC_POSTHOG_KEY || "").trim();
const posthogHost = String(process.env.NEXT_PUBLIC_POSTHOG_HOST || "").trim();

function sanitizeProperties(properties?: PostHogProperties) {
  if (!properties) return undefined;

  const entries = Object.entries(properties).filter(([, value]) => value !== undefined);
  if (!entries.length) return undefined;
  return Object.fromEntries(entries);
}

function ensurePostHogReady() {
  if (typeof window === "undefined" || !posthogKey || !posthogHost) return false;

  if (!window.__AETHER_POSTHOG_INITIALIZED__) {
    posthog.init(posthogKey, {
      api_host: posthogHost,
      autocapture: true,
    });
    window.__AETHER_POSTHOG_INITIALIZED__ = true;
  }

  return true;
}

export function initPostHog() {
  ensurePostHogReady();
}

export function capturePostHogEvent(eventName: string, properties?: PostHogProperties) {
  if (!ensurePostHogReady()) return;
  posthog.capture(eventName, sanitizeProperties(properties));
}

export function identifyPostHogUser(userId: string, properties?: PostHogProperties) {
  if (!userId || !ensurePostHogReady()) return;
  posthog.identify(userId, sanitizeProperties(properties));
}

export function resetPostHogUser() {
  if (!ensurePostHogReady()) return;
  posthog.reset();
}
