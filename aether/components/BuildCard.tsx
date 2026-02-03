import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Icons } from './ui/Icons';

interface BuildSummaryCardProps {
    summary: string;
}

/**
 * Displays the build summary at the end of generation
 * Parses bullet points (• or -) and renders them on separate lines
 */
export const BuildSummaryCard: React.FC<BuildSummaryCardProps> = ({ summary }) => {
    if (!summary) return null;

    // Split by bullet points to render separately (handles both • and - formats)
    // Also handle markdown-style lists with **bold** items
    const lines = summary.split(/\n|(?=- \*\*)|(?=• )/);
    const intro: string[] = [];
    const bullets: string[] = [];

    for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;

        // Check if it's a bullet point (starts with - or •)
        if (trimmed.startsWith('- ') || trimmed.startsWith('• ')) {
            bullets.push(trimmed.replace(/^[-•]\s*/, ''));
        } else if (bullets.length === 0) {
            // Only add to intro if we haven't started bullets yet
            intro.push(trimmed);
        } else {
            // If we've started bullets but this line doesn't start with one,
            // it might be continuation or a different format
            bullets.push(trimmed);
        }
    }

    return (
        <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-sm text-foreground leading-relaxed"
        >
            {/* Intro text */}
            {intro.length > 0 && <p className="mb-2">{intro.join(' ')}</p>}

            {/* Bullet points */}
            {bullets.length > 0 && (
                <ul className="space-y-1 text-muted-foreground">
                    {bullets.map((bullet, i) => {
                        // Parse markdown bold (**text**) into styled spans
                        const parts = bullet.split(/(\*\*[^*]+\*\*)/g);

                        return (
                            <li key={i} className="flex items-start gap-2">
                                <span className="text-primary shrink-0">•</span>
                                <span>
                                    {parts.map((part, j) => {
                                        if (part.startsWith('**') && part.endsWith('**')) {
                                            return <strong key={j} className="text-foreground font-semibold">{part.slice(2, -2)}</strong>;
                                        }
                                        return <span key={j}>{part}</span>;
                                    })}
                                </span>
                            </li>
                        );
                    })}
                </ul>
            )}
        </motion.div>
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

    // Format token count for display (e.g., 1234 -> "1.2K", 12345 -> "12.3K")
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
            {/* Header - Clickable to expand/collapse */}
            <button
                onClick={() => setIsExpanded(!isExpanded)}
                className="flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground micro w-full"
            >
                <motion.div
                    animate={{ rotate: isExpanded ? 90 : 0 }}
                    transition={{ duration: 0.2 }}
                >
                    <Icons.ChevronRight size={14} />
                </motion.div>

                <Icons.Check size={14} className="text-emerald-500" />

                <span className="font-mono">
                    {actions.length} action{actions.length !== 1 ? 's' : ''} taken
                </span>

                {/* Token count on the right */}
                {tokenCount && tokenCount > 0 && (
                    <>
                        <span className="text-muted-foreground mx-1">•</span>
                        <span className="font-mono text-muted-foreground">
                            {formatTokens(tokenCount)} tokens
                        </span>
                    </>
                )}
            </button>

            {/* Expandable content */}
            <AnimatePresence>
                {isExpanded && (
                    <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.2 }}
                        className="overflow-hidden"
                    >
                        <div className="mt-2 pl-5 space-y-1.5 border-l border-border">
                            {actions.map((action) => (
                                <motion.div
                                    key={action.fileName}
                                    initial={{ opacity: 0, x: -10 }}
                                    animate={{ opacity: 1, x: 0 }}
                                    className="flex items-center gap-2 text-xs font-mono"
                                >
                                    <Icons.Check size={12} className="text-emerald-500 shrink-0" />
                                    <span className="text-muted-foreground">Wrote</span>
                                    <span className="px-1.5 py-0.5 rounded bg-muted text-muted-foreground">
                                        {action.fileName}
                                    </span>
                                    {/* Line count badge */}
                                    {action.lineCount > 0 && (
                                        <span className="text-[10px] text-muted-foreground bg-muted px-1.5 py-0.5 rounded">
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
