import * as Sentry from "@sentry/nextjs";

import { initPostHog } from "./lib/posthog-client";
import { getClientSentryOptions } from "./lib/sentry-options";

Sentry.init({
  ...getClientSentryOptions(),
  integrations: [
    Sentry.replayIntegration({
      maskAllText: true,
      maskAllInputs: true,
      blockAllMedia: true,
    }),
  ],
});

initPostHog();

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
