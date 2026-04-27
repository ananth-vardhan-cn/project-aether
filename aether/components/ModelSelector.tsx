import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { AIModel, AI_MODELS, AIProvider } from '../types';
import { Icons } from './ui/Icons';
import { createPortal } from 'react-dom';
import Image from 'next/image';
import { useRouter } from 'next/navigation';

const FREE_PLAN_LOCKED_MODEL_IDS = new Set(['gemini-3.1-pro-preview']);

function isLockedForFreePlan(model?: AIModel | null, isFreePlan = false) {
    return Boolean(isFreePlan && model && FREE_PLAN_LOCKED_MODEL_IDS.has(model.id));
}

// ============== SHARED COMPONENTS ==============

// Provider Logo Component using actual image files
export const ProviderLogo = ({
    provider,
    size = 16,
    geminiVariant = 'orb',
}: {
    provider: AIProvider;
    size?: number;
    geminiVariant?: 'image' | 'orb';
}) => {
    const logoMap: Record<AIProvider, string> = {
        gemini: '/images/gemini.jpg',
    };

    if (provider === 'gemini' && geminiVariant === 'orb') {
        return <Icons.Gemini size={size} className="rounded-sm" />;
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
}

const ModelDetailsCard: React.FC<ModelDetailsCardProps> = ({ model, isConfigured }) => (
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
            <div className="w-6 h-6 flex items-center justify-center shrink-0">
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
                    Model currently unavailable. Try another model or check your plan access.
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
    isFreePlan?: boolean;
    onUpgradeClick: () => void;
    onHoverModel?: (model: AIModel | null) => void;
    onClose: () => void;
}

const ModelDropdown: React.FC<ModelDropdownProps> = ({
    selectedModel,
    onSelectModel,
    configuredProviders,
    isFreePlan = false,
    onUpgradeClick,
    onHoverModel,
    onClose,
}) => {
    const availableModels = AI_MODELS.filter((model) => configuredProviders[model.provider]);

    return (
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
                {selectedModel?.provider === 'gemini' ? 'Google Gemini' : 'Select Provider'}
            </span>
        </div>
        <div className="max-h-[400px] overflow-y-auto custom-scrollbar p-1">
            {availableModels.length ? availableModels.map((model, index) => {
                const prevModel = index > 0 ? availableModels[index - 1] : null;
                const showDivider = prevModel && prevModel.provider !== model.provider;
                const isLocked = isLockedForFreePlan(model, isFreePlan);


                return (
                    <React.Fragment key={model.id}>
                        {/* Provider divider */}
                        {showDivider && (
                            <div className="my-1.5 mx-1 border-t border-border" />
                        )}

                        <div
                            role={isLocked ? 'group' : 'button'}
                            tabIndex={isLocked ? -1 : 0}
                            onClick={(e) => {
                                if (isLocked) return;
                                e.stopPropagation();
                                onSelectModel(model);
                                onClose();
                            }}
                            onKeyDown={(e) => {
                                if (isLocked || (e.key !== 'Enter' && e.key !== ' ')) return;
                                e.preventDefault();
                                onSelectModel(model);
                                onClose();
                            }}
                            onMouseEnter={() => onHoverModel?.(model)}
                            className={`w-full px-2 py-1.5 flex items-center gap-2.5 transition-colors text-left relative group rounded-lg ${selectedModel?.id === model.id
                                ? 'bg-muted'
                                : isLocked ? 'opacity-80' : 'hover:bg-muted cursor-pointer'
                                }`}
                        >
                            {/* Provider Logo */}
                            <div className="w-6 h-6 flex items-center justify-center shrink-0">
                                <ProviderLogo provider={model.provider} size={14} />
                            </div>

                            <div className="flex-1 min-w-0">
                                <span className={`text-sm font-medium truncate ${selectedModel?.id === model.id ? 'text-foreground' : 'text-muted-foreground'
                                    }`}>
                                    {model.name}
                                </span>
                            </div>

                            {isLocked ? (
                                <button
                                    type="button"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        onUpgradeClick();
                                    }}
                                    className="shrink-0 rounded-full border border-primary/40 bg-primary/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-primary transition-colors hover:bg-primary hover:text-primary-foreground"
                                >
                                    Upgrade
                                </button>
                            ) : selectedModel?.id === model.id ? (
                                <span className="text-[9px] font-bold bg-muted text-primary px-1.5 py-0.5 rounded border border-border">
                                    ACTIVE
                                </span>
                            ) : null}
                        </div>
                    </React.Fragment>
                );
            }) : (
                <div className="px-3 py-4 text-xs text-muted-foreground">
                    No app-managed models are available.
                </div>
            )}
        </div>
    </motion.div>
    );
};

// ============== MAIN MODEL SELECTOR (Composed from above) ==============

interface ModelSelectorProps {
    selectedModel?: AIModel;
    onSelectModel: (model: AIModel) => void;
    configuredProviders: Record<AIProvider, boolean>;
    disabled?: boolean;
    showDetailsPanel?: boolean; // Show explanation card on hover
    triggerClassName?: string;
    geminiOrbInTrigger?: boolean;
    isFreePlan?: boolean;
}

export const ModelSelector: React.FC<ModelSelectorProps> = ({
    selectedModel,
    onSelectModel,
    configuredProviders,
    disabled = false,
    showDetailsPanel = true,
    triggerClassName,
    geminiOrbInTrigger = false,
    isFreePlan = false,
}) => {
    const router = useRouter();
    const [isOpen, setIsOpen] = useState(false);
    const [hoveredModel, setHoveredModel] = useState<AIModel | null>(null);
    const [showDisabledTooltip, setShowDisabledTooltip] = useState(false);
    const containerRef = useRef<HTMLDivElement>(null);
    const [menuPosition, setMenuPosition] = useState<{ top: number; left: number } | null>(null);

    useEffect(() => {
        if (!selectedModel) return;
        if (configuredProviders[selectedModel.provider] && !isLockedForFreePlan(selectedModel, isFreePlan)) return;
        const fallback = AI_MODELS.find((model) => configuredProviders[model.provider] && !isLockedForFreePlan(model, isFreePlan));
        if (fallback) onSelectModel(fallback);
    }, [configuredProviders, isFreePlan, onSelectModel, selectedModel]);

    const handleUpgradeClick = () => {
        setIsOpen(false);
        router.push('/pricing');
    };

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
                            isFreePlan={isFreePlan}
                            onUpgradeClick={handleUpgradeClick}
                            onHoverModel={showDetailsPanel ? setHoveredModel : undefined}
                            onClose={() => setIsOpen(false)}
                        />

                        {/* Details Panel - Only when showDetailsPanel is true */}
                        <AnimatePresence mode="wait">
                            {showDetailsPanel && hoveredModel && isOpen && (
                                <ModelDetailsCard
                                    model={hoveredModel}
                                    isConfigured={configuredProviders[hoveredModel.provider]}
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
