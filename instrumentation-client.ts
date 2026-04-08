import * as Sentry from "@sentry/nextjs";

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

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
