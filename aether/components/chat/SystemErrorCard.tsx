import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Icons } from '../ui/Icons';

export const SystemErrorCard: React.FC<{ error: string; isFixing?: boolean }> = ({ error, isFixing = false }) => {
    const [isExpanded, setIsExpanded] = useState(false);

    const statusText = isFixing
        ? 'Analyzing and fixing the error...'
        : 'Analyzed and fixed runtime error';

    return (
        <div className="flex animate-in fade-in slide-in-from-bottom-2 duration-300 w-full">
            <div className="glass-strong glass-border glass-shadow rounded-xl overflow-hidden w-full max-w-[85%] text-foreground">
                <button
                    onClick={() => setIsExpanded(!isExpanded)}
                    className="w-full flex items-center justify-between p-3 text-left hover:bg-muted micro gap-3"
                >
                    <div className="flex items-center gap-2 text-foreground text-sm font-medium">
                        {isFixing && (
                            <div className="w-4 h-4 rounded-full border-2 border-aether-lime border-t-transparent animate-spin shrink-0" />
                        )}
                        <span>{statusText}</span>
                    </div>
                    <div className={`text-muted-foreground transition-transform duration-200 ${isExpanded ? 'rotate-90' : ''}`}>
                        <Icons.ChevronRight size={16} />
                    </div>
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
                            <div className="p-3 pt-0 text-xs font-mono text-muted-foreground break-words leading-relaxed border-t border-border whitespace-pre-wrap">
                                {error}
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>
        </div>
    );
};
