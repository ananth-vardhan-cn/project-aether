"use client";

import * as Sentry from "@sentry/nextjs";
import type { CSSProperties } from "react";
import { useEffect } from "react";

import { fontVariables } from "@/lib/fonts";
import "./globals.css";

type GlobalErrorProps = {
  error: Error & { digest?: string };
  reset: () => void;
};

export default function GlobalError({ error, reset }: GlobalErrorProps) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <html
      lang="en"
      className="dark"
      style={{ colorScheme: "dark" } as CSSProperties}
      suppressHydrationWarning
    >
      <body
        className={`bg-background text-foreground font-sans antialiased ${fontVariables}`}
      >
        <main className="flex min-h-screen items-center justify-center px-6 py-16">
          <div className="bg-card border-border w-full max-w-xl rounded-3xl border p-8 shadow-2xl">
            <p className="text-muted-foreground text-sm uppercase tracking-[0.24em]">
              Unexpected Error
            </p>
            <h1 className="mt-4 text-3xl font-semibold tracking-tight">
              Something went wrong.
            </h1>
            <p className="text-muted-foreground mt-3 text-sm leading-6">
              The error has been reported to Sentry. You can retry from here, and if the
              problem persists we will have the stack trace in the dashboard.
            </p>
            {error.digest ? (
              <p className="text-muted-foreground mt-4 text-xs">
                Reference: <span className="font-mono">{error.digest}</span>
              </p>
            ) : null}
            <div className="mt-8 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => reset()}
                className="bg-primary text-primary-foreground rounded-full px-5 py-2.5 text-sm font-medium"
              >
                Try again
              </button>
              <a
                href="/studio"
                className="border-border text-foreground rounded-full border px-5 py-2.5 text-sm font-medium"
              >
                Back to studio
              </a>
            </div>
          </div>
        </main>
      </body>
    </html>
  );
}
