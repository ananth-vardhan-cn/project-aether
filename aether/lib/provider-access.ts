import type { AIProvider } from '../types';

export function getAppManagedProviderAvailability(): Record<AIProvider, boolean> {
  return {
    gemini: true,
  };
}
