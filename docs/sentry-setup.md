# Sentry Setup

This repo now includes the Sentry SDK for Next.js App Router across:

- browser navigation and client errors
- server runtime errors
- edge runtime errors
- App Router global render errors

## Required environment variables

For the minimum runtime setup:

Set these in Vercel for `Production`, `Preview`, and `Development` as needed:

```bash
NEXT_PUBLIC_SENTRY_DSN=
```

## Required for source map upload

These are needed if you want readable source-mapped stack traces from build uploads:

```bash
SENTRY_ORG=
SENTRY_PROJECT=
SENTRY_AUTH_TOKEN=
```

## Optional environment variables

These are useful once the base wiring is working:

```bash
SENTRY_ENVIRONMENT=
SENTRY_RELEASE=
SENTRY_DSN=
NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE=0.1
NEXT_PUBLIC_SENTRY_REPLAYS_SESSION_SAMPLE_RATE=0
NEXT_PUBLIC_SENTRY_REPLAYS_ON_ERROR_SAMPLE_RATE=1
```

Notes:

- `NEXT_PUBLIC_SENTRY_DSN` is enough for the initial runtime setup. `SENTRY_DSN` is an optional server-side override.
- `SENTRY_ORG`, `SENTRY_PROJECT`, and `SENTRY_AUTH_TOKEN` are used for source map upload during build.
- The current defaults are conservative: tracing is `1.0` in development and `0.1` in production, full-session replay is off by default, and replay-on-error is on.

## Files added for the integration

- `instrumentation-client.ts`
- `instrumentation.ts`
- `sentry.server.config.ts`
- `sentry.edge.config.ts`
- `app/global-error.tsx`

## Verify

1. Add the environment variables in Vercel.
2. Deploy the app.
3. Trigger a client error from a page button or temporary test route.
4. Confirm the issue appears in Sentry with source-mapped stack traces.

If stack traces are minified in Sentry, double-check `SENTRY_ORG`, `SENTRY_PROJECT`, and `SENTRY_AUTH_TOKEN`.
