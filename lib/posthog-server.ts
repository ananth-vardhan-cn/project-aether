import "server-only";

import { PostHog } from "posthog-node";

type ServerPostHogProperties = Record<string, string | number | boolean | null | undefined>;

function asString(value: unknown) {
  return typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim();
}

function getPostHogProjectToken() {
  return asString(
    process.env.POSTHOG_PROJECT_TOKEN
    || process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN
    || process.env.NEXT_PUBLIC_POSTHOG_KEY
  );
}

function getPostHogHost() {
  return asString(process.env.POSTHOG_HOST || process.env.NEXT_PUBLIC_POSTHOG_HOST);
}

function sanitizeProperties(properties?: ServerPostHogProperties) {
  if (!properties) return undefined;
  const entries = Object.entries(properties).filter(([, value]) => value !== undefined);
  if (!entries.length) return undefined;
  return Object.fromEntries(entries);
}

export function isServerPostHogConfigured() {
  return Boolean(getPostHogProjectToken() && getPostHogHost());
}

export async function captureServerPostHogEvent(args: {
  distinctId: string;
  event: string;
  properties?: ServerPostHogProperties;
}) {
  const projectToken = getPostHogProjectToken();
  const host = getPostHogHost();
  const distinctId = asString(args.distinctId);
  const event = asString(args.event);

  if (!projectToken || !host || !distinctId || !event) return false;

  const client = new PostHog(projectToken, { host });
  try {
    client.capture({
      distinctId,
      event,
      properties: sanitizeProperties(args.properties),
    });
    await client.shutdown();
    return true;
  } catch {
    return false;
  }
}
