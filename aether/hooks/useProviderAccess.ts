import type { AIProvider } from '../types';
import {
  computeEffectiveProviderAvailability,
  getProviderMode,
  isByokManagementEnabled,
} from '../lib/provider-access';

export function useProviderAccess() {
  const byokManagementEnabled = isByokManagementEnabled();
  const providerMode = getProviderMode();
  const configuredProviders: Record<AIProvider, boolean> = computeEffectiveProviderAvailability({
    gemini: false,
    anthropic: false,
    openai: false,
  });

  return {
    providerMode,
    byokManagementEnabled,
    configuredProviders,
  };
}
