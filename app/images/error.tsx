"use client";

import * as Sentry from "@sentry/nextjs";
import Link from "next/link";
import { useEffect } from "react";

type ImagesErrorProps = {
  error: Error & { digest?: string };
  reset: () => void;
};

export default function ImagesError({ error, reset }: ImagesErrorProps) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <main className="min-h-screen bg-background px-6 py-16 text-foreground">
      <div className="mx-auto flex min-h-[60vh] max-w-xl items-center">
        <div className="w-full rounded-3xl border border-border bg-card p-8 shadow-2xl">
          <p className="text-sm uppercase tracking-[0.24em] text-muted-foreground">
            Images
          </p>
          <h1 className="mt-4 text-3xl font-semibold tracking-tight">
            Images could not load.
          </h1>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            Please try again. If it keeps happening, you can return to the studio
            and continue working.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => reset()}
              className="rounded-full bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground"
            >
              Try again
            </button>
            <Link
              href="/studio"
              className="rounded-full border border-border px-5 py-2.5 text-sm font-medium text-foreground"
            >
              Back to studio
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
