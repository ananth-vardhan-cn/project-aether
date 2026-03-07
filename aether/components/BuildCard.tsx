import React, { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { buildSummaryToPoints } from '@/lib/build-summary';
import { Icons } from './ui/Icons';
import type { GenerationStep } from '../types';

interface BuildSummaryCardProps {
    summary: string;
}

export const BuildSummaryCard: React.FC<BuildSummaryCardProps> = ({ summary }) => {
    const summaryPoints = buildSummaryToPoints(summary);
    if (!summaryPoints.length) return null;

    return (
        <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-sm leading-relaxed text-foreground"
        >
            <ul className="space-y-2">
                {summaryPoints.map((point, index) => (
                    <li key={`${point}-${index}`} className="flex gap-2">
                        <span className="mt-[0.45rem] h-1.5 w-1.5 shrink-0 rounded-full bg-foreground/70" />
                        <span>{point}</span>
                    </li>
                ))}
            </ul>
        </motion.div>
    );
};

interface LiveBuildProgressCardProps {
    buildPlan?: string;
    steps: GenerationStep[];
    elapsedSeconds: number;
    isAutoFixing?: boolean;
}

const NON_FILE_STEP_IDS = new Set([
    'init',
    'preview',
    'retry',
    'auth-refresh',
    'model-fallback',
]);

export const LiveBuildProgressCard: React.FC<LiveBuildProgressCardProps> = ({
    buildPlan,
    steps,
    elapsedSeconds,
    isAutoFixing = false,
}) => {
    const visibleSteps = useMemo(
        () => steps.filter((step) => step && String(step.id || '').trim().length > 0),
        [steps]
    );

    const fileSteps = useMemo(
        () => visibleSteps.filter((step) => !NON_FILE_STEP_IDS.has(step.id)),
        [visibleSteps]
    );

    const completedFileCount = fileSteps.filter((step) => step.status === 'completed').length;
    const currentStep = [...visibleSteps].reverse().find((step) => step.status === 'in-progress') ?? visibleSteps[0] ?? null;
    const statusLabel = currentStep?.label || 'Analyzing requirements';
    const displayPlan = String(buildPlan || '').trim();

    return (
        <div className="animate-in fade-in slide-in-from-bottom-2 duration-300">
            {!isAutoFixing && (
                <div className="flex items-center gap-2 mb-2">
                    <span className="text-base font-semibold tracking-tight text-foreground">Badger</span>
                </div>
            )}

            {!isAutoFixing && (
                <div className="flex items-center gap-1.5 mb-3 text-xs text-muted-foreground font-mono">
                    <Icons.Lightbulb size={12} />
                    <span>Thought for {elapsedSeconds}s</span>
                </div>
            )}

            {displayPlan ? (
                <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="text-sm text-foreground leading-relaxed mb-4"
                >
                    {displayPlan}
                </motion.div>
            ) : (
                <div className="mb-4 text-sm leading-relaxed text-muted-foreground">
                    Reviewing the request and laying out the first files.
                </div>
            )}

            <div className="rounded-2xl border border-border/70 bg-card/40 px-4 py-3">
                <div className="flex flex-wrap items-center gap-3 mb-3">
                    <div className="relative flex items-center justify-center w-5 h-5">
                        <div className="absolute h-2.5 w-2.5 rounded-full bg-primary animate-ping opacity-40" />
                        <div className="h-2 w-2 rounded-full bg-primary" />
                    </div>
                    <span className="rounded-full border border-primary/30 bg-primary/10 px-2.5 py-1 text-[10px] font-mono font-bold uppercase tracking-[0.22em] text-primary">
                        Live Updates
                    </span>
                    <span className="min-w-0 flex-1 truncate font-mono text-xs text-foreground">
                        {statusLabel}
                    </span>
                    {fileSteps.length > 0 && (
                        <span className="rounded-full bg-muted px-2.5 py-1 text-[10px] font-mono text-muted-foreground">
                            {completedFileCount}/{fileSteps.length} files
                        </span>
                    )}
                </div>

                <div className="space-y-1.5 max-h-[320px] overflow-y-auto custom-scrollbar">
                    {visibleSteps.map((step) => (
                        <div key={step.id} className="flex items-center gap-3 py-2 text-xs font-mono">
                            <div className="h-5 w-5 shrink-0 flex items-center justify-center">
                                {step.status === 'completed' ? (
                                    <div className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-400">
                                        <Icons.Check size={12} strokeWidth={3} />
                                    </div>
                                ) : step.status === 'in-progress' ? (
                                    <div className="h-5 w-5 rounded-full border-2 border-primary border-t-transparent animate-spin" />
                                ) : (
                                    <div className="h-5 w-5 rounded-full border border-border bg-card" />
                                )}
                            </div>

                            <span className={`flex-1 truncate ${step.status === 'completed' ? 'text-muted-foreground' : step.status === 'in-progress' ? 'text-foreground' : 'text-muted-foreground'}`}>
                                {step.label}
                            </span>

                            {step.lineCount && step.lineCount > 0 && (
                                <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] text-muted-foreground">
                                    {step.lineCount} lines
                                </span>
                            )}

                            {step.status === 'in-progress' && (
                                <span className="text-[10px] text-primary animate-pulse">
                                    live
                                </span>
                            )}
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
};

interface PersistedActionsCardProps {
    actions: { fileName: string; lineCount: number }[];
    tokenCount?: number;
}

/**
 * Displays persisted actions (file names with line counts) that were saved with the message
 * Used for showing actions after page reload when generationSteps are no longer available
 */
export const PersistedActionsCard: React.FC<PersistedActionsCardProps> = ({ actions, tokenCount }) => {
    const [isExpanded, setIsExpanded] = useState(false);

    if (!actions || actions.length === 0) return null;

    const formatTokens = (tokens: number) => {
        if (tokens >= 1000) {
            return `${(tokens / 1000).toFixed(1)}K`;
        }
        return tokens.toString();
    };

    return (
        <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
        >
            <button
                onClick={() => setIsExpanded(!isExpanded)}
                className="micro flex w-full items-center gap-2 text-xs text-muted-foreground hover:text-foreground"
            >
                <motion.div
                    animate={{ rotate: isExpanded ? 90 : 0 }}
                    transition={{ duration: 0.2 }}
                >
                    <Icons.ChevronRight size={14} />
                </motion.div>

                <Icons.Check size={14} className="shrink-0 text-emerald-500" />

                <span className="font-mono">
                    {actions.length} action{actions.length !== 1 ? 's' : ''} taken
                </span>

                {tokenCount && tokenCount > 0 && (
                    <>
                        <span className="mx-1 text-muted-foreground">&bull;</span>
                        <span className="font-mono text-muted-foreground">
                            {formatTokens(tokenCount)} tokens
                        </span>
                    </>
                )}
            </button>

            <AnimatePresence>
                {isExpanded && (
                    <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.2 }}
                        className="overflow-hidden"
                    >
                        <div className="mt-2 space-y-1.5 border-l border-border pl-5">
                            {actions.map((action) => (
                                <motion.div
                                    key={action.fileName}
                                    initial={{ opacity: 0, x: -10 }}
                                    animate={{ opacity: 1, x: 0 }}
                                    className="flex items-center gap-2 text-xs font-mono"
                                >
                                    <Icons.Check size={12} className="shrink-0 text-emerald-500" />
                                    <span className="text-muted-foreground">Wrote</span>
                                    <span className="rounded bg-muted px-1.5 py-0.5 text-muted-foreground">
                                        {action.fileName}
                                    </span>
                                    {action.lineCount > 0 && (
                                        <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                                            {action.lineCount} lines
                                        </span>
                                    )}
                                </motion.div>
                            ))}
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </motion.div>
    );
};
