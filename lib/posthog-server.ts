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

let posthogClient: PostHog | null = null;

function getServerPostHogClient() {
  if (posthogClient) return posthogClient;

  const projectToken = getPostHogProjectToken();
  const host = getPostHogHost();
  if (!projectToken || !host) return null;

  posthogClient = new PostHog(projectToken, {
    host,
    flushAt: 1,
    flushInterval: 0,
  });
  return posthogClient;
}

export function isServerPostHogConfigured() {
  return Boolean(getPostHogProjectToken() && getPostHogHost());
}

export async function captureServerPostHogEvent(args: {
  distinctId: string;
  event: string;
  properties?: ServerPostHogProperties;
}) {
  const distinctId = asString(args.distinctId);
  const event = asString(args.event);
  const client = getServerPostHogClient();
  if (!client || !distinctId || !event) return false;

  try {
    client.capture({
      distinctId,
      event,
      properties: sanitizeProperties(args.properties),
    });
    return true;
  } catch {
    return false;
  } finally {
    try {
      // Flush queued events on each call without tearing down the shared client.
      await client.flush();
    } catch {
      // Best-effort analytics should not break the request path.
    }
  }
}
