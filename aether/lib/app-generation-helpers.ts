export function getGenerationFailureMessage(error: unknown): { message: string; retryable: boolean } {
  const errorLike = error as { message?: string; status?: number; code?: string };
  const message = errorLike?.message || '';
  const lowered = message.toLowerCase();
  const normalizedCode = String(errorLike?.code || '').trim().toUpperCase();

  if (normalizedCode === 'CONCURRENCY_LIMIT') {
    return {
      message: 'You already have a generation in progress (running or queued). If you don’t see it, wait ~2 minutes and retry.',
      retryable: false,
    };
  }

  if (normalizedCode === 'RATE_LIMITED') {
    return {
      message: 'Too many generations started too quickly. Please wait a minute and try again.',
      retryable: false,
    };
  }

  if (
    normalizedCode === 'EMAIL_NOT_VERIFIED'
    || lowered.includes('email_not_verified')
    || lowered.includes('verify your email to unlock free credits')
  ) {
    return {
      message: 'Verify your email to unlock your free credits.',
      retryable: false,
    };
  }

  if (
    lowered.includes('generation_quota_exceeded') ||
    lowered.includes('monthly_limit_reached')
  ) {
    return {
      message: 'Generation limit reached for your plan. Upgrade or wait for quota reset.',
      retryable: false,
    };
  }

  if (errorLike.status === 503 || message.includes('503') || lowered.includes('overloaded') || lowered.includes('unavailable')) {
    return {
      message: 'The model is overloaded (503). Please retry in a few seconds.',
      retryable: true,
    };
  }

  if (errorLike.message?.includes('429') || errorLike.status === 429 || errorLike.message?.includes('quota')) {
    return {
      message: 'You have exceeded the generation rate limit (429). Please try again in a minute.',
      retryable: false,
    };
  }

  if (lowered.includes('timeout')) {
    return {
      message: 'The request timed out. Please retry.',
      retryable: true,
    };
  }

  if (
    normalizedCode === 'INCOMPLETE_GENERATION'
    || normalizedCode === 'GENERATION_NO_HTML_OUTPUT'
    || lowered.includes('incomplete_generation')
    || lowered.includes('generation_no_html_output')
    || lowered.includes('generation ended before closing the project')
    || lowered.includes('generation ended before all files were fully written')
    || lowered.includes('generation completed without a usable html page')
  ) {
    return {
      message: 'The model returned an incomplete app. Please retry or switch to Gemini 3 Flash.',
      retryable: true,
    };
  }

  if (lowered.includes('worker_limit')) {
    return {
      message: 'The model hit an execution limit. Try a shorter prompt or switch to Gemini 3 Flash.',
      retryable: false,
    };
  }

  if (lowered.includes('generation_output_too_large')) {
    return {
      message: 'Generation output was too large. Try a shorter prompt or switch to Gemini 3 Flash.',
      retryable: false,
    };
  }

  const status = (error as { status?: number })?.status ?? (error as { context?: { status?: number } })?.context?.status;
  if (message && message !== 'Edge Function returned a non-2xx status code') {
    return { message, retryable: false };
  }
  if (typeof status === 'number' && status >= 400 && status < 600) {
    return { message: `Request failed (${status}).`, retryable: false };
  }

  return {
    message: 'I encountered an issue connecting to the generation service. Please try again.',
    retryable: false,
  };
}

export function extractDesignEditInstruction(prompt: string): string | null {
  const source = String(prompt || '');
  if (!source.startsWith('Update ONLY the selected element in `')) return null;

  const match = source.match(
    /(?:^|\n)Task:\s*([\s\S]*?)(?:\n\nConstraints:|\nConstraints:|$)/
  );
  const task = match?.[1]?.trim();
  return task || null;
}

export function stripDesignEditTaskBlock(prompt: string): string {
  const source = String(prompt || '');
  if (!source.startsWith('Update ONLY the selected element in `')) return source.trim();
  return source
    .replace(
      /(?:^|\n)Task:\s*[\s\S]*?(?=\n\nConstraints:|\nConstraints:|$)/,
      ''
    )
    .trim();
}
