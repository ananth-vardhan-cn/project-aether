import React, { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';

import { Icons } from './ui/Icons';
import { useApiKeys, AIProvider } from '../hooks/useApiKeys';
import { ProviderLogo } from './ModelSelector';

interface ApiKeysModalProps {
    isOpen: boolean;
    onClose: () => void;
}

const PROVIDERS: { id: AIProvider; name: string; placeholder: string }[] = [
    { id: 'gemini', name: 'Google Gemini', placeholder: 'AIza…' },
    { id: 'anthropic', name: 'Anthropic Claude', placeholder: 'sk-ant-…' },
    { id: 'openai', name: 'OpenAI', placeholder: 'sk-…' },
];

export function ApiKeysModal({ isOpen, onClose }: ApiKeysModalProps) {
    const { configured, loading, error, saveApiKey, deleteApiKey } = useApiKeys();
    const [inputs, setInputs] = useState<Record<AIProvider, string>>({
        gemini: '',
        anthropic: '',
        openai: '',
    });
    const [savingProvider, setSavingProvider] = useState<AIProvider | null>(null);
    const [focusedProvider, setFocusedProvider] = useState<AIProvider | null>(null);

    const handleSave = async (provider: AIProvider) => {
        const key = inputs[provider].trim();
        if (!key) return;

        setSavingProvider(provider);
        const success = await saveApiKey(provider, key);
        if (success) {
            setInputs((prev) => ({ ...prev, [provider]: '' }));
        }
        setSavingProvider(null);
    };

    const handleDelete = async (provider: AIProvider) => {
        setSavingProvider(provider);
        await deleteApiKey(provider);
        setSavingProvider(null);
    };

    return (
        <Dialog
            open={isOpen}
            onOpenChange={(open) => {
                if (!open) onClose();
            }}
        >
            <DialogContent className="api-keys-modal sm:max-w-lg" showCloseButton={false}>
                <DialogHeader className="api-keys-modal__header gap-1">
                    <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                            <DialogTitle className="api-keys-modal__title flex items-center gap-2">
                                <Icons.Key className="api-keys-modal__title-icon text-muted-foreground h-5 w-5" />
                                API Keys
                            </DialogTitle>
                            <DialogDescription className="api-keys-modal__description">
                                Configure providers to unlock premium models.
                            </DialogDescription>
                        </div>
                        <Button type="button" variant="ghost" size="icon" onClick={onClose} className="api-keys-modal__close">
                            <Icons.X className="h-5 w-5" />
                            <span className="sr-only">Close</span>
                        </Button>
                    </div>
                </DialogHeader>

                {error ? (
                    <div className="api-keys-modal__error border-destructive/30 bg-destructive/10 text-destructive flex items-start gap-2 rounded-md border px-3 py-2 text-sm">
                        <Icons.AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                        <span className="min-w-0">{error}</span>
                    </div>
                ) : null}

                <div className="api-keys-modal__providers grid gap-3">
                    {PROVIDERS.map((provider) => {
                        const hasValue = Boolean(inputs[provider.id]?.trim());
                        const isFocused = focusedProvider === provider.id;
                        const isConfigured = Boolean(configured[provider.id]);

                        return (
                            <div
                                key={provider.id}
                                className={[
                                    'api-keys-modal__provider rounded-lg border p-4 transition-colors',
                                    isFocused || hasValue ? 'bg-card' : 'bg-muted/40 hover:bg-muted/60',
                                ].join(' ')}
                            >
                                <div className="flex items-start gap-4">
                                    <div className="api-keys-modal__provider-logo bg-background text-foreground flex h-10 w-10 items-center justify-center rounded-md border shadow-xs">
                                        <ProviderLogo provider={provider.id} size={20} />
                                    </div>

                                    <div className="min-w-0 flex-1 space-y-2">
                                        <div className="flex items-center justify-between gap-3">
                                            <div className="min-w-0">
                                                <div className="api-keys-modal__provider-name text-sm font-medium">{provider.name}</div>
                                                <div className="api-keys-modal__provider-status text-muted-foreground text-xs">
                                                    {isConfigured ? 'Configured' : 'Not configured'}
                                                </div>
                                            </div>
                                        </div>

                                        <div className="grid gap-2">
                                            <Label className="sr-only">{provider.name} API key</Label>
                                            <div className="relative">
                                                <Input
                                                    value={inputs[provider.id]}
                                                    onFocus={() => setFocusedProvider(provider.id)}
                                                    onBlur={() => setFocusedProvider(null)}
                                                    onChange={(e) =>
                                                        setInputs((prev) => ({
                                                            ...prev,
                                                            [provider.id]: e.target.value,
                                                        }))
                                                    }
                                                    placeholder={
                                                        isConfigured && !inputs[provider.id]
                                                            ? '••••••••••••••••••••••••••••••'
                                                            : `Enter ${provider.name} API key`
                                                    }
                                                    className="api-keys-modal__input pr-10 font-mono text-xs"
                                                />
                                                <Icons.Lock className="text-muted-foreground pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2" />
                                            </div>
                                        </div>
                                    </div>

                                    <div className="flex shrink-0 items-center gap-2">
                                        {isConfigured && !hasValue ? (
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="icon"
                                                onClick={() => handleDelete(provider.id)}
                                                disabled={loading || savingProvider === provider.id}
                                                className="api-keys-modal__delete text-destructive hover:bg-destructive/10 hover:text-destructive"
                                                title="Delete key"
                                            >
                                                {savingProvider === provider.id ? (
                                                    <Icons.Loader2 className="h-4 w-4 animate-spin" />
                                                ) : (
                                                    <Icons.Trash className="h-4 w-4" />
                                                )}
                                                <span className="sr-only">Delete key</span>
                                            </Button>
                                        ) : (
                                            <Button
                                                type="button"
                                                onClick={() => handleSave(provider.id)}
                                                disabled={loading || !hasValue || savingProvider === provider.id}
                                            >
                                                {savingProvider === provider.id ? (
                                                    <Icons.Loader2 className="h-4 w-4 animate-spin" />
                                                ) : (
                                                    'Save'
                                                )}
                                            </Button>
                                        )}
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>

                <Separator />

                <div className="api-keys-modal__footer flex items-center justify-between gap-4">
                    <div className="api-keys-modal__security text-muted-foreground flex items-center gap-1.5 text-[10px]">
                        <Icons.Shield className="h-3 w-3" />
                        <span>End-to-end encrypted storage</span>
                    </div>
                    <a
                        href="https://aether.ai/docs/keys"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="api-keys-modal__help text-muted-foreground hover:text-foreground flex items-center gap-1 text-[10px]"
                    >
                        Need help?
                        <Icons.ExternalLink className="h-3 w-3" />
                    </a>
                </div>
            </DialogContent>
        </Dialog>
    );
}
