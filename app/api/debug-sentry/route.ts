import * as Sentry from "@sentry/nextjs";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function asString(value: unknown) {
  return typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim();
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const source = asString(url.searchParams.get("source")) || "manual-verification";
  const runId = asString(url.searchParams.get("runId")) || `${Date.now()}`;
  const message = `sentry-verification:${source}:${runId}`;

  const eventId = Sentry.captureException(new Error(message), {
    level: "error",
    tags: {
      feature: "sentry-verification",
      source,
      runId,
    },
    extra: {
      path: url.pathname,
      environment: process.env.VERCEL_ENV || process.env.NODE_ENV || "unknown",
    },
  });

  await Sentry.flush(5000);

  return NextResponse.json(
    {
      ok: true,
      eventId,
      message,
      environment: process.env.VERCEL_ENV || process.env.NODE_ENV || "unknown",
    },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
