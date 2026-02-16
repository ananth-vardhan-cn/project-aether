export function getGenerationFailureMessage(error: unknown): { message: string; retryable: boolean } {
  const errorLike = error as { message?: string; status?: number };
  const message = errorLike?.message || '';
  const lowered = message.toLowerCase();

  if (
    lowered.includes('generation_quota_exceeded') ||
    lowered.includes('daily_limit_reached') ||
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
      message: 'You have exceeded the API rate limit (429). Please try again in a minute or check your API key quota.',
      retryable: true,
    };
  }

  if (lowered.includes('timeout')) {
    return {
      message: 'The request timed out. Please retry.',
      retryable: true,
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
    message: 'I encountered an issue connecting to the Aether. Please ensure your API key is valid.',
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
