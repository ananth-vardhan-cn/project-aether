import type { AIProvider } from '../types';

export type ProviderMode = 'byok' | 'hybrid' | 'app';

const APP_MANAGED_FALLBACK_PROVIDERS: AIProvider[] = ['gemini'];

function parseProviderList(raw: string | undefined): Set<AIProvider> {
  const values = String(raw || '')
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
  const providers = new Set<AIProvider>();
  for (const value of values) {
    if (value === 'all') {
      providers.add('gemini');
      providers.add('anthropic');
      providers.add('openai');
      continue;
    }
    if (value === 'gemini' || value === 'anthropic' || value === 'openai') {
      providers.add(value);
    }
  }
  return providers;
}

export function getProviderMode(): ProviderMode {
  return 'app';
}

export function getAppManagedProviders(): Set<AIProvider> {
  const configured = parseProviderList(process.env.NEXT_PUBLIC_AETHER_APP_MANAGED_PROVIDERS);
  return configured.size ? configured : new Set(APP_MANAGED_FALLBACK_PROVIDERS);
}

export function getAppManagedProviderAvailability(): Record<AIProvider, boolean> {
  const providers = getAppManagedProviders();
  return {
    gemini: providers.has('gemini'),
    anthropic: providers.has('anthropic'),
    openai: providers.has('openai'),
  };
}

export function isByokManagementEnabled() {
  return false;
}

export function computeEffectiveProviderAvailability(_byokConfigured: Record<AIProvider, boolean>) {
  void _byokConfigured;
  return getAppManagedProviderAvailability();
}
