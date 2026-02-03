import React, { useEffect, useMemo, useState } from 'react';
import type { File } from '../../types';
import type { ProjectVersion } from '../../hooks/useProjectVersions';
import { Icons } from '../ui/Icons';
import * as Diff from 'diff';

const summarizePrompt = (prompt: string): string => {
    if (!prompt) return 'Initial version';

    const cleanPrompt = prompt.trim().toLowerCase();
    const words = cleanPrompt.split(' ').slice(0, 8);
    let summary = words.join(' ');
    if (summary.length > 50) {
        summary = summary.substring(0, 47) + '...';
    }
    return summary.charAt(0).toUpperCase() + summary.slice(1);
};

type VersionHistoryViewProps = {
    versions: ProjectVersion[];
    versionsLoading: boolean;
    currentFiles: File[];
    onRevert?: (version: ProjectVersion) => void;
    onPreviewVersion?: (version: ProjectVersion | null) => void;
    previewingVersionId?: string | null;
};

export const VersionHistoryView: React.FC<VersionHistoryViewProps> = ({
    versions,
    versionsLoading,
    currentFiles,
    onRevert,
    onPreviewVersion,
    previewingVersionId,
}) => {
    const [diffVersion, setDiffVersion] = useState<ProjectVersion | null>(null);
    const [selectedFile, setSelectedFile] = useState<string | null>(null);
    const [openMenuId, setOpenMenuId] = useState<string | null>(null);

    const handleRevert = (version: ProjectVersion) => {
        if (confirm('Revert to this version? This will replace your current code.')) {
            onRevert?.(version);
        }
        setOpenMenuId(null);
    };

    const handlePreview = (version: ProjectVersion) => {
        const isLatestVersion = versions.length > 0 && versions[0].id === version.id;
        if (isLatestVersion) {
            onPreviewVersion?.(null);
        } else {
            onPreviewVersion?.(version);
        }
        setOpenMenuId(null);
    };

    const handleViewChanges = (version: ProjectVersion) => {
        setDiffVersion(version);
        if (version.files.length > 0) setSelectedFile(version.files[0].name);
        setOpenMenuId(null);
    };

    const diffResult = useMemo(() => {
        if (!diffVersion || !selectedFile) return [];
        const oldFile = diffVersion.files.find(f => f.name === selectedFile);
        const newFile = currentFiles.find(f => f.name === selectedFile);
        return Diff.diffLines(oldFile?.content || '', newFile?.content || '');
    }, [diffVersion, selectedFile, currentFiles]);

    const allFileNames = useMemo(() => {
        if (!diffVersion) return [];
        const names = new Set<string>();
        diffVersion.files.forEach(f => names.add(f.name));
        currentFiles.forEach(f => names.add(f.name));
        return Array.from(names).sort();
    }, [diffVersion, currentFiles]);

    useEffect(() => {
        const handleClickOutside = () => setOpenMenuId(null);
        if (openMenuId) {
            document.addEventListener('click', handleClickOutside);
            return () => document.removeEventListener('click', handleClickOutside);
        }
    }, [openMenuId]);

    return (
        <div className="flex-1 overflow-y-auto p-4 space-y-2 scrollbar-hide">
            {versionsLoading ? (
                <div className="flex items-center justify-center py-10">
                    <div className="animate-spin w-6 h-6 border-2 border-aether-lime border-t-transparent rounded-full" />
                </div>
            ) : versions.length === 0 ? (
                <div className="text-center py-10 text-muted-foreground">
                    <Icons.History size={32} className="mx-auto mb-3 opacity-50" />
                    <p className="text-sm">No versions yet</p>
                    <p className="text-xs mt-1">Versions are saved after each generation</p>
                </div>
            ) : (
                versions.map((version) => {
                    const isSelected = previewingVersionId === version.id;
                    return (
                        <div
                            key={version.id}
                            onClick={() => handlePreview(version)}
                            className={`group flex items-center justify-between p-3 rounded-xl border micro cursor-pointer ${isSelected
                                ? 'bg-muted border-primary'
                                : 'bg-muted hover:bg-muted/70 border-border'
                                }`}
                        >
                            <div className="flex-1 min-w-0">
                                <p className={`text-sm font-medium truncate micro ${isSelected ? 'text-primary' : 'text-foreground'
                                    }`}>
                                    {summarizePrompt(version.prompt)}
                                </p>
                                <p className="text-xs text-muted-foreground font-mono mt-0.5">
                                    {version.createdAt.toLocaleString(undefined, {
                                        month: 'short',
                                        day: 'numeric',
                                        hour: '2-digit',
                                        minute: '2-digit'
                                    })}
                                </p>
                            </div>

                            <div className="flex items-center gap-1 ml-3 opacity-0 group-hover:opacity-100 transition-opacity">
                                <button
                                    onClick={(e) => { e.stopPropagation(); handlePreview(version); }}
                                    className="p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted rounded-lg micro"
                                    title="Preview"
                                >
                                    <Icons.Eye size={14} />
                                </button>
                                <button
                                    onClick={(e) => { e.stopPropagation(); handleViewChanges(version); }}
                                    className="p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted rounded-lg micro"
                                    title="View changes"
                                >
                                    <Icons.Code size={14} />
                                </button>
                                <button
                                    onClick={(e) => { e.stopPropagation(); handleRevert(version); }}
                                    className="p-1.5 text-muted-foreground hover:text-primary hover:bg-muted rounded-lg micro"
                                    title="Revert"
                                >
                                    <Icons.Refresh size={14} />
                                </button>

                                <div className="relative">
                                    <button
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            setOpenMenuId(openMenuId === version.id ? null : version.id);
                                        }}
                                        className="p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted rounded-lg micro"
                                        title="More options"
                                    >
                                        <Icons.MoreVertical size={14} />
                                    </button>

                                    {openMenuId === version.id && (
                                        <div
                                            className="absolute right-0 top-full mt-1 w-44 glass-strong glass-border glass-shadow rounded-xl z-50 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-150 text-foreground"
                                            onClick={(e) => e.stopPropagation()}
                                        >
                                            <button
                                                onClick={() => handlePreview(version)}
                                                className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-foreground hover:bg-muted micro"
                                            >
                                                <Icons.Eye size={14} className="text-muted-foreground" />
                                                Preview
                                            </button>
                                            <button
                                                onClick={() => handleViewChanges(version)}
                                                className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-foreground hover:bg-muted micro"
                                            >
                                                <Icons.Code size={14} className="text-muted-foreground" />
                                                View Changes
                                            </button>
                                            <div className="border-t border-border" />
                                            <button
                                                onClick={() => handleRevert(version)}
                                                className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-primary hover:bg-muted micro"
                                            >
                                                <Icons.Refresh size={14} />
                                                Restore Version
                                            </button>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    );
                })
            )}

            {diffVersion && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
                    <div className="absolute inset-0 bg-black/55 backdrop-blur-md" onClick={() => setDiffVersion(null)} />
                    <div className="relative z-10 w-full max-w-4xl h-[70vh] glass-strong glass-border glass-shadow rounded-2xl overflow-hidden flex flex-col text-foreground">
                        <div className="flex items-center justify-between p-3 border-b border-border">
                            <span className="text-sm font-medium">Changes: {summarizePrompt(diffVersion.prompt)} â†’ Current</span>
                            <button onClick={() => setDiffVersion(null)} className="p-1.5 text-muted-foreground hover:text-foreground micro">
                                <Icons.X size={16} />
                            </button>
                        </div>
                        <div className="flex flex-1 overflow-hidden">
                            <div className="w-40 border-r border-border overflow-y-auto bg-muted">
                                {allFileNames.map(name => (
                                    <button
                                        key={name}
                                        onClick={() => setSelectedFile(name)}
                                        className={`w-full text-left px-3 py-2 text-xs font-mono truncate micro ${selectedFile === name ? 'bg-background text-primary' : 'text-muted-foreground hover:bg-muted/70 hover:text-foreground'}`}
                                    >
                                        {name.split('/').pop()}
                                    </button>
                                ))}
                            </div>
                            <div className="flex-1 overflow-auto p-3 font-mono text-xs">
                                {diffResult.map((part, i) => (
                                    <div key={i} className={`whitespace-pre-wrap ${part.added ? 'bg-emerald-500/20 text-emerald-300' : part.removed ? 'bg-red-500/20 text-red-300' : 'text-muted-foreground'}`}>
                                        {part.value}
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};
