import React, { useEffect, useRef, useState } from 'react';
import type { Message } from '../../types';
import type { ProjectVersion } from '../../hooks/useProjectVersions';
import { Icons } from '../ui/Icons';

type AssistantMessageActionsProps = {
    message: Message;
    onRevert?: (version: ProjectVersion) => void;
    versions?: ProjectVersion[];
};

export const AssistantMessageActions: React.FC<AssistantMessageActionsProps> = ({
    message,
    onRevert,
    versions = [],
}) => {
    const [showMenu, setShowMenu] = useState(false);
    const [copied, setCopied] = useState(false);
    const menuRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const handleClickOutside = (e: MouseEvent) => {
            if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
                setShowMenu(false);
            }
        };
        if (showMenu) {
            document.addEventListener('mousedown', handleClickOutside);
            return () => document.removeEventListener('mousedown', handleClickOutside);
        }
    }, [showMenu]);

    const handleCopy = async () => {
        const textToCopy = message.content + (message.buildSummary ? `\n\n${message.buildSummary}` : '');
        await navigator.clipboard.writeText(textToCopy);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };

    const handleRevert = () => {
        const matchingVersion = versions.find(
            (v) => Math.abs(v.createdAt.getTime() - message.timestamp) < 60000
        );
        if (matchingVersion && onRevert) {
            onRevert(matchingVersion);
        }
    };

    const formatTokens = (count: number) => {
        if (count >= 1000) {
            return `${(count / 1000).toFixed(1)}K`;
        }
        return count.toString();
    };
    const tokensUsed = message.tokenCount || 0;

    return (
        <div className="flex items-center gap-1 mt-3">
            <button
                onClick={handleRevert}
                className="p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted rounded-lg micro"
                title="Revert to this version"
            >
                <Icons.Undo size={16} />
            </button>

            <button
                onClick={handleCopy}
                className="p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted rounded-lg micro"
                title={copied ? 'Copied!' : 'Copy response'}
            >
                {copied ? <Icons.Check size={16} className="text-emerald-400" /> : <Icons.Copy size={16} />}
            </button>

            <div ref={menuRef} className="relative">
                <button
                    onClick={() => setShowMenu(!showMenu)}
                    className="p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted rounded-lg micro"
                    title="More options"
                >
                    <Icons.MoreHorizontal size={16} />
                </button>

                {showMenu && (
                    <div className="absolute bottom-full left-0 mb-2 w-44 glass-strong glass-border glass-shadow rounded-xl overflow-hidden animate-in fade-in slide-in-from-bottom-2 duration-150 z-50 text-foreground">
                        <div className="flex items-center justify-between px-4 py-2.5 text-sm text-muted-foreground">
                            <span>Worked for</span>
                            <span className="text-foreground font-mono">{message.thinkingTime || 0}s</span>
                        </div>

                        <div className="flex items-center justify-between px-4 py-2.5 text-sm text-muted-foreground border-t border-border">
                            <span>Tokens used</span>
                            <span className="text-foreground font-mono">{formatTokens(tokensUsed)}</span>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
};
