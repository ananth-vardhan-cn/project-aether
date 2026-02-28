import type { AIProvider } from '../types';

export type ProviderMode = 'byok' | 'hybrid' | 'app';

const ALL_PROVIDERS: AIProvider[] = ['gemini', 'anthropic', 'openai'];

function parseBooleanEnv(value: string | undefined): boolean | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toLowerCase();
  if (!normalized) return null;
  if (['1', 'true', 'yes', 'on'].includes(normalized)) return true;
  if (['0', 'false', 'no', 'off'].includes(normalized)) return false;
  return null;
}

function parseProviderMode(raw: string | undefined): ProviderMode {
  const normalized = String(raw || '').trim().toLowerCase();
  if (normalized === 'app' || normalized === 'hybrid' || normalized === 'byok') {
    return normalized;
  }
  return 'hybrid';
}

function parseProviderList(raw: string | undefined): Set<AIProvider> {
  if (!String(raw || '').trim()) {
    return new Set<AIProvider>();
  }
  const values = String(raw || '')
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
  const providers = new Set<AIProvider>();
  for (const value of values) {
    if (value === 'all') {
      for (const provider of ALL_PROVIDERS) providers.add(provider);
      continue;
    }
    if (value === 'gemini' || value === 'anthropic' || value === 'openai') {
      providers.add(value);
    }
  }
  return providers;
}

export function getProviderMode(): ProviderMode {
  return parseProviderMode(process.env.NEXT_PUBLIC_AETHER_PROVIDER_MODE);
}

export function getAppManagedProviders(): Set<AIProvider> {
  return parseProviderList(process.env.NEXT_PUBLIC_AETHER_APP_MANAGED_PROVIDERS);
}

export function isByokManagementEnabled() {
  const explicit = parseBooleanEnv(process.env.NEXT_PUBLIC_AETHER_BYOK_MANAGEMENT_ENABLED);
  if (explicit != null) return explicit;
  return getProviderMode() !== 'app';
}

export function computeEffectiveProviderAvailability(byokConfigured: Record<AIProvider, boolean>) {
  const mode = getProviderMode();
  const appProviders = getAppManagedProviders();
  const appConfigured: Record<AIProvider, boolean> = {
    gemini: appProviders.has('gemini'),
    anthropic: appProviders.has('anthropic'),
    openai: appProviders.has('openai'),
  };

  if (mode === 'app') {
    return appConfigured;
  }

  if (mode === 'hybrid') {
    return {
      gemini: Boolean(byokConfigured.gemini || appConfigured.gemini),
      anthropic: Boolean(byokConfigured.anthropic || appConfigured.anthropic),
      openai: Boolean(byokConfigured.openai || appConfigured.openai),
    };
  }

  return {
    gemini: Boolean(byokConfigured.gemini),
    anthropic: Boolean(byokConfigured.anthropic),
    openai: Boolean(byokConfigured.openai),
  };
}
