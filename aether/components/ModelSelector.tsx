import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { AIModel, AI_MODELS, AIProvider } from '../types';
import { Icons } from './ui/Icons';
import { createPortal } from 'react-dom';
import Image from 'next/image';

const GeminiOrbLogo = ({ size = 16 }: { size?: number }) => {
    const gradientId = React.useId();

    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <circle cx="12" cy="12" r="10" fill={`url(#${gradientId})`} />
            <defs>
                <radialGradient id={gradientId} cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(7 6) rotate(44) scale(19.5)">
                    <stop stopColor="#8C61FF" />
                    <stop offset="0.42" stopColor="#D86480" />
                    <stop offset="0.76" stopColor="#F08446" />
                    <stop offset="1" stopColor="#F5BF2A" />
                </radialGradient>
            </defs>
        </svg>
    );
};

// ============== SHARED COMPONENTS ==============

// Provider Logo Component using actual image files
export const ProviderLogo = ({
    provider,
    size = 16,
    geminiVariant = 'image',
}: {
    provider: AIProvider;
    size?: number;
    geminiVariant?: 'image' | 'orb';
}) => {
    const logoMap: Record<AIProvider, string> = {
        gemini: '/images/gemini.jpg',
        anthropic: '/images/claude-logo-png_seeklogo-554534.png',
        openai: '/images/chatgpt.png'
    };

    if (provider === 'gemini' && geminiVariant === 'orb') {
        return <GeminiOrbLogo size={size} />;
    }

    return (
        <Image
            src={logoMap[provider]}
            alt={`${provider} logo`}
            width={size}
            height={size}
            className="rounded-sm object-contain"
        />
    );
};

// Metric Bar Component for details panel
const MetricBar = ({ value, label }: { value: number; label: string }) => (
    <div className="flex items-center justify-between gap-4 text-xs group/metric">
        <span className="text-muted-foreground font-medium w-20">{label}</span>
        <div className="flex gap-1">
            {[1, 2, 3, 4, 5].map((level) => (
                <div
                    key={level}
                    className={`h-1.5 rounded-full transition-all duration-300 w-5 ${level <= value
                        ? 'bg-primary'
                        : 'bg-border'
                        }`}
                />
            ))}
        </div>
    </div>
);

// ============== MODEL DETAILS CARD ==============

interface ModelDetailsCardProps {
    model: AIModel;
    isConfigured: boolean;
    canManageApiKeys?: boolean;
}

const ModelDetailsCard: React.FC<ModelDetailsCardProps> = ({ model, isConfigured, canManageApiKeys = false }) => (
    <motion.div
        key={model.id}
        initial={{ opacity: 0, x: -10, scale: 0.95 }}
        animate={{ opacity: 1, x: 0, scale: 1 }}
        exit={{ opacity: 0, x: -10, scale: 0.95 }}
        transition={{ duration: 0.2 }}
        className="w-[340px] glass-strong glass-border glass-shadow rounded-xl p-4 flex flex-col gap-2.5 pointer-events-auto text-foreground"
    >
        {/* Compact Header */}
        <div className="flex items-center gap-2">
            <div className={`w-6 h-6 rounded-md flex items-center justify-center shrink-0 ${model.provider === 'gemini' ? 'bg-blue-500/10' :
                model.provider === 'anthropic' ? 'bg-orange-500/10' :
                    'bg-muted'
                }`}>
                <ProviderLogo provider={model.provider} size={14} />
            </div>
            <h3 className="text-sm font-bold">{model.name}</h3>
        </div>

        {/* Capabilities - Comma separated */}
        {model.capabilities && (
            <p className="text-xs text-muted-foreground leading-relaxed">
                {model.capabilities.join(', ')}
            </p>
        )}

        {/* Metrics */}
        {model.metrics && (
            <div className="space-y-2.5 bg-muted p-3 rounded-lg border border-border">
                <MetricBar value={model.metrics.speed} label="Speed" />
                <MetricBar value={model.metrics.intelligence} label="Intelligence" />
                <MetricBar value={model.metrics.context} label="Context" />
            </div>
        )}

        {/* Warning */}
        {!isConfigured && (
            <div className="mt-auto bg-muted border border-border rounded-lg p-2.5 flex items-start gap-2">
                <Icons.Lock size={14} className="text-muted-foreground shrink-0 mt-0.5" />
                <p className="text-xs text-muted-foreground">
                    {canManageApiKeys
                        ? 'Provider not configured. Click "Configure Keys" to enable.'
                        : 'Provider currently unavailable. Try another model or check your plan access.'}
                </p>
            </div>
        )}
    </motion.div>
);

// ============== MODEL DROPDOWN ==============

interface ModelDropdownProps {
    selectedModel?: AIModel;
    onSelectModel: (model: AIModel) => void;
    configuredProviders: Record<AIProvider, boolean>;
    onApiKeysClick?: () => void;
    onHoverModel?: (model: AIModel | null) => void;
    onClose: () => void;
    canManageApiKeys?: boolean;
}

const ModelDropdown: React.FC<ModelDropdownProps> = ({
    selectedModel,
    onSelectModel,
    configuredProviders,
    onApiKeysClick,
    onHoverModel,
    onClose,
    canManageApiKeys = false,
}) => (
    <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 10 }}
        transition={{ duration: 0.15 }}
        className="w-[230px] glass-strong glass-border glass-shadow rounded-xl overflow-hidden flex flex-col pointer-events-auto text-foreground"
        onMouseLeave={() => onHoverModel?.(null)}
    >
        {/* Provider Name Header */}
        <div className="px-3 py-2 bg-muted border-b border-border">
            <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
                {selectedModel?.provider === 'gemini' ? 'Google Gemini' :
                    selectedModel?.provider === 'anthropic' ? 'Claude' :
                        selectedModel?.provider === 'openai' ? 'OpenAI' : 'Select Provider'}
            </span>
        </div>
        <div className="max-h-[400px] overflow-y-auto custom-scrollbar p-1">
            {AI_MODELS.map((model, index) => {
                const isProviderConfigured = configuredProviders[model.provider];
                const prevModel = index > 0 ? AI_MODELS[index - 1] : null;
                const showDivider = prevModel && prevModel.provider !== model.provider;


                return (
                    <React.Fragment key={model.id}>
                        {/* Provider divider */}
                        {showDivider && (
                            <div className="my-1.5 mx-1 border-t border-border" />
                        )}

                        <button
                            onClick={(e) => {
                                e.stopPropagation();
                                if (isProviderConfigured) {
                                    onSelectModel(model);
                                    onClose();
                                } else if (onApiKeysClick && canManageApiKeys) {
                                    onClose();
                                    onApiKeysClick();
                                }
                            }}
                            onMouseEnter={() => onHoverModel?.(model)}
                            className={`w-full px-2 py-1.5 flex items-center gap-2.5 transition-colors text-left relative group rounded-lg ${selectedModel?.id === model.id && isProviderConfigured
                                ? 'bg-muted'
                                : 'hover:bg-muted'
                                } ${!isProviderConfigured ? 'opacity-50 cursor-not-allowed' : ''}`}
                        >
                            {/* Provider Logo */}
                            <div className={`w-6 h-6 rounded-md flex items-center justify-center shrink-0 ${selectedModel?.id === model.id
                                ? 'bg-muted'
                                : 'bg-background group-hover:bg-muted'
                                }`}>
                                <ProviderLogo provider={model.provider} size={14} />
                            </div>

                            <div className="flex-1 min-w-0">
                                <span className={`text-sm font-medium truncate ${selectedModel?.id === model.id ? 'text-foreground' : 'text-muted-foreground'
                                    }`}>
                                    {model.name}
                                </span>
                            </div>

                            {/* Right side: Active badge or Lock icon */}
                            {selectedModel?.id === model.id ? (
                                <span className="text-[9px] font-bold bg-muted text-primary px-1.5 py-0.5 rounded border border-border">
                                    ACTIVE
                                </span>
                            ) : !isProviderConfigured && (
                                <Icons.Lock size={12} className="text-muted-foreground" />
                            )}
                        </button>
                    </React.Fragment>
                );
            })}
        </div>

        {canManageApiKeys && onApiKeysClick ? (
            <div className="p-2 border-t border-border bg-muted">
                <button
                    onClick={() => {
                        onClose();
                        onApiKeysClick();
                    }}
                    className="w-full py-2.5 px-3 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 micro flex items-center justify-center gap-2 shadow-sm active:scale-[0.98] text-xs font-medium"
                >
                    <Icons.Settings size={12} />
                    <span>Configure Keys</span>
                </button>
            </div>
        ) : null}
    </motion.div>
);

// ============== MAIN MODEL SELECTOR (Composed from above) ==============

interface ModelSelectorProps {
    selectedModel?: AIModel;
    onSelectModel: (model: AIModel) => void;
    configuredProviders: Record<AIProvider, boolean>;
    disabled?: boolean;
    onApiKeysClick?: () => void;
    showDetailsPanel?: boolean; // Show explanation card on hover
    triggerClassName?: string;
    geminiOrbInTrigger?: boolean;
}

export const ModelSelector: React.FC<ModelSelectorProps> = ({
    selectedModel,
    onSelectModel,
    configuredProviders,
    disabled = false,
    onApiKeysClick,
    showDetailsPanel = true,
    triggerClassName,
    geminiOrbInTrigger = false,
}) => {
    const [isOpen, setIsOpen] = useState(false);
    const [hoveredModel, setHoveredModel] = useState<AIModel | null>(null);
    const [showDisabledTooltip, setShowDisabledTooltip] = useState(false);
    const containerRef = useRef<HTMLDivElement>(null);
    const [menuPosition, setMenuPosition] = useState<{ top: number; left: number } | null>(null);

    // Calculate menu position to open upwards
    useEffect(() => {
        if (isOpen && containerRef.current) {
            const rect = containerRef.current.getBoundingClientRect();
            setMenuPosition({
                top: rect.top - 10, // Slight gap
                left: rect.left
            });
            // Reset hovered model when menu opens
            setHoveredModel(null);
        }
    }, [isOpen]);

    // Close on click outside
    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
                // Check if clicking inside the portal menu (which is not a child in DOM tree)
                const portalMenu = document.getElementById('model-selector-portal');
                if (portalMenu && !portalMenu.contains(event.target as Node)) {
                    setIsOpen(false);
                }
            }
        };

        if (isOpen) {
            document.addEventListener('mousedown', handleClickOutside);
        }
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
        };
    }, [isOpen]);

    return (
        <div className="relative" ref={containerRef}>
            <div
                className="relative"
                onMouseEnter={() => disabled && setShowDisabledTooltip(true)}
                onMouseLeave={() => setShowDisabledTooltip(false)}
            >
                <button
                    onClick={() => !disabled && setIsOpen(!isOpen)}
                    className={`${triggerClassName ? `${triggerClassName} ` : ''}flex items-center gap-2 px-3 py-1.5 rounded-lg border micro active:scale-[0.98] ${isOpen
                        ? 'bg-muted border-border text-foreground'
                        : 'bg-muted border-transparent hover:border-border text-muted-foreground hover:text-foreground'
                        } ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
                >
                    {selectedModel ? (
                        <span className="model-selector__trigger-logo inline-flex items-center justify-center shrink-0">
                            <ProviderLogo
                                provider={selectedModel.provider}
                                size={18}
                                geminiVariant={geminiOrbInTrigger ? 'orb' : 'image'}
                            />
                        </span>
                    ) : null}

                    <span className="model-selector__trigger-label text-sm font-medium">{selectedModel?.name || 'Select Model'}</span>
                    <Icons.ChevronDown size={14} className={`model-selector__trigger-chevron transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`} />
                </button>

                {/* Disabled Tooltip */}
                <AnimatePresence>
                    {showDisabledTooltip && disabled && (
                        <motion.div
                            initial={{ opacity: 0, y: 4 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: 4 }}
                            transition={{ duration: 0.15 }}
                            className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-3 py-1.5 glass-strong glass-border glass-shadow rounded-lg whitespace-nowrap z-50 text-foreground"
                        >
                            <span className="text-xs text-muted-foreground">Model switching unavailable during generation</span>
                            <div className="absolute top-full left-1/2 -translate-x-1/2 -mt-px">
                                <div className="w-2 h-2 bg-background border-r border-b border-border rotate-45 -translate-y-1"></div>
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>

            {/* Portal the menu to avoid clipping/z-index issues */}
            {isOpen && menuPosition && createPortal(
                <div
                    id="model-selector-portal"
                    className="fixed inset-0 z-[9999] pointer-events-none"
                    style={{ zIndex: 9999 }}
                >
                    <div className="absolute inset-0 pointer-events-auto" onClick={() => setIsOpen(false)} />

                    <div
                        className="absolute pointer-events-auto flex items-end gap-2"
                        style={{
                            top: menuPosition.top,
                            left: menuPosition.left,
                            transform: 'translateY(-100%)'
                        }}
                    >
                        {/* Model Dropdown */}
                        <ModelDropdown
                            selectedModel={selectedModel}
                            onSelectModel={onSelectModel}
                            configuredProviders={configuredProviders}
                            onApiKeysClick={onApiKeysClick}
                            canManageApiKeys={Boolean(onApiKeysClick)}
                            onHoverModel={showDetailsPanel ? setHoveredModel : undefined}
                            onClose={() => setIsOpen(false)}
                        />

                        {/* Details Panel - Only when showDetailsPanel is true */}
                        <AnimatePresence mode="wait">
                            {showDetailsPanel && hoveredModel && isOpen && (
                                <ModelDetailsCard
                                    model={hoveredModel}
                                    isConfigured={configuredProviders[hoveredModel.provider]}
                                    canManageApiKeys={Boolean(onApiKeysClick)}
                                />
                            )}
                        </AnimatePresence>
                    </div>
                </div>,
                document.body
            )}
        </div>
    );
};
