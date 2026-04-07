import type { AIProvider } from '../types';
import { getAppManagedProviderAvailability } from '../lib/provider-access';

export function useProviderAccess() {
  const configuredProviders: Record<AIProvider, boolean> = getAppManagedProviderAvailability();

  return {
    configuredProviders,
  };
}
