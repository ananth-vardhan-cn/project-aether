import { useMemo } from 'react';

import type { AIProvider } from '../types';
import {
  computeEffectiveProviderAvailability,
  getProviderMode,
  isByokManagementEnabled,
} from '../lib/provider-access';
import { useApiKeys } from './useApiKeys';

export function useProviderAccess() {
  const byokManagementEnabled = isByokManagementEnabled();
  const providerMode = getProviderMode();
  const apiKeys = useApiKeys({ enabled: byokManagementEnabled });

  const configuredProviders = useMemo<Record<AIProvider, boolean>>(
    () => computeEffectiveProviderAvailability(apiKeys.configured),
    [apiKeys.configured]
  );

  return {
    providerMode,
    byokManagementEnabled,
    configuredProviders,
    apiKeys,
  };
}
