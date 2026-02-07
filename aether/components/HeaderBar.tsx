import React from 'react';
import { Icons } from './ui/Icons';
import { Logo } from './ui/Logo';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

interface HeaderBarProps {
    currentProjectId: string | null;
    onHome?: () => void;
    // Version history props
    showVersionHistory?: boolean;
    onVersionHistoryClick?: () => void;
    onCloseVersionHistory?: () => void;
    // Projects toggle props
    onToggleProjects?: () => void;
    showProjects?: boolean;
    transparent?: boolean;
}

export const HeaderBar: React.FC<HeaderBarProps> = ({
    currentProjectId,
    onHome,
    showVersionHistory = false,
    onVersionHistoryClick,
    onCloseVersionHistory,
    onToggleProjects,
    showProjects = false,
    transparent = false,
}) => {
    const handleBack = () => {
        if (onHome) {
            onHome();
            return;
        }
        window.location.href = '/';
    };

    return (
        <div
            className={`h-12 flex items-center justify-between px-3 shrink-0 transition-all z-50 ${
                transparent
                    ? 'bg-transparent border-transparent absolute top-0 left-0 right-0'
                    : 'bg-background/80 supports-[backdrop-filter]:bg-background/60 border-b backdrop-blur'
            }`}
        >
            {/* Left: Logo (with dropdown) + Projects */}
            <div className="flex items-center gap-3 min-w-0">
                {currentProjectId ? (
                    <Button
                        type="button"
                        variant="ghost"
                        className="px-2"
                        onClick={handleBack}
                        title="Back to Home"
                    >
                        <span className="flex items-center gap-2 font-semibold text-sm tracking-tight">
                            <Icons.ChevronLeft size={16} className="text-muted-foreground" />
                            <span className="text-foreground">Back</span>
                        </span>
                    </Button>
                ) : (
                    <div className="px-2">
                        <span className="flex items-center gap-2 font-semibold text-sm tracking-tight">
                            <Logo className="w-5 h-5" />
                            <span className="text-foreground">Aether</span>
                            <Badge variant="secondary" className="rounded-full text-[10px]">
                                Beta
                            </Badge>
                        </span>
                    </div>
                )}

            </div>

            {/* Right: Projects + Version History */}
            <div className="flex items-center gap-0">
                {currentProjectId && (
                    <div className="inline-flex items-center gap-[2px] rounded-full border border-border bg-muted p-[3px] shadow-sm">
                        <button
                            type="button"
                            onClick={onToggleProjects}
                            className={`px-2 py-[4px] rounded-full text-xs font-semibold leading-none tracking-tight micro whitespace-nowrap inline-flex items-center gap-1 ${
                                showProjects
                                    ? 'bg-background text-foreground shadow-sm'
                                    : 'text-muted-foreground hover:text-foreground hover:bg-background/60'
                            }`}
                            title="Projects"
                        >
                            <Icons.Layout size={14} />
                            <span>Projects</span>
                        </button>

                        {onVersionHistoryClick ? (
                            <button
                                type="button"
                                onClick={showVersionHistory ? onCloseVersionHistory : onVersionHistoryClick}
                                className={`px-2 py-[4px] rounded-full text-xs font-semibold leading-none tracking-tight micro whitespace-nowrap inline-flex items-center gap-1 ${
                                    showVersionHistory
                                        ? 'bg-background text-foreground shadow-sm'
                                        : 'text-muted-foreground hover:text-foreground hover:bg-background/60'
                                }`}
                                title={showVersionHistory ? 'Back to chat' : 'Version History'}
                            >
                                <Icons.History size={14} />
                                <span>History</span>
                            </button>
                        ) : null}
                    </div>
                )}

            </div>
        </div>
    );
};
