import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Icons } from './ui/Icons';
import { Logo } from './ui/Logo';
import { File } from '../types';
import { getPreviewHtml } from '../lib/siteFiles';
import { exportProjectAsZip } from '../lib/exportProject';
import { CodeBlock, type CodeBlockLanguage } from '@/components/ui/code-block';

interface SharedProject {
    id: string;
    name: string;
    files: Array<{ name: string; content: string; type: string }>;
    previewCode: string;
    createdAt: string;
}

interface SharedProjectViewProps {
    shareId: string;
    initialPath?: string;
    onBack: () => void;
}

function toCodeLanguage(type?: File["type"]): CodeBlockLanguage {
    if (type === 'html') return 'html';
    if (type === 'css') return 'css';
    if (type === 'javascript') return 'javascript';
    if (type === 'typescript') return 'typescript';
    if (type === 'json') return 'json';
    return 'text';
}

export const SharedProjectView: React.FC<SharedProjectViewProps> = ({ shareId, initialPath, onBack }) => {
    const [project, setProject] = useState<SharedProject | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [isDownloading, setIsDownloading] = useState(false);

    useEffect(() => {
        const fetchProject = async () => {
            setLoading(true);
            setError(null);

            try {
                const resolvedPath = String(initialPath || '').trim();
                const query = resolvedPath
                    ? `?path=${encodeURIComponent(resolvedPath)}`
                    : '';
                const response = await fetch(`/api/share/${encodeURIComponent(shareId)}${query}`, {
                    method: 'GET',
                });
                const payload = (await response.json().catch(() => ({}))) as Partial<SharedProject> & {
                    error?: string;
                };
                if (!response.ok) {
                    throw new Error(payload?.error || 'Project not found');
                }
                if (!payload) throw new Error('Project not found');

                setProject(payload as SharedProject);
            } catch (err: unknown) {
                const message = err instanceof Error ? err.message : 'Failed to load project';
                setError(message);
            } finally {
                setLoading(false);
            }
        };

        fetchProject();
    }, [initialPath, shareId]);

    const typedFiles = useMemo((): File[] => {
        if (!project?.files?.length) return [];
        return project.files.map((f) => ({
            name: f.name,
            content: f.content,
            type: f.type as File['type'],
        }));
    }, [project?.files]);

    const htmlPreview = useMemo(() => {
        if (String(initialPath || '').trim() && String(project?.previewCode || '').trim()) {
            return String(project?.previewCode || '');
        }
        if (!typedFiles.length) return '';
        return getPreviewHtml(typedFiles, project?.previewCode || '');
    }, [initialPath, project?.previewCode, typedFiles]);

    const shouldRenderHtml = Boolean(htmlPreview?.trim());

    const handleDownloadZip = useCallback(async () => {
        if (!project || !typedFiles.length || isDownloading) return;
        setIsDownloading(true);
        try {
            await exportProjectAsZip(project.name || 'aether-project', typedFiles);
        } finally {
            setIsDownloading(false);
        }
    }, [isDownloading, project, typedFiles]);

    const [activeFileName, setActiveFileName] = useState<string>('');

    useEffect(() => {
        if (!typedFiles.length) {
            setActiveFileName('');
            return;
        }
        if (activeFileName && typedFiles.some((file) => file.name === activeFileName)) return;
        const htmlName =
            typedFiles.find((file) => file.name.toLowerCase() === 'index.html')?.name ??
            typedFiles.find((file) => file.name.toLowerCase().endsWith('.html'))?.name ??
            typedFiles[0].name;
        setActiveFileName(htmlName);
    }, [activeFileName, typedFiles]);

    if (loading) {
        return (
            <div className="flex h-screen w-full bg-background text-foreground items-center justify-center">
                <div className="flex flex-col items-center gap-4">
                    <div className="animate-spin w-10 h-10 border-2 border-primary border-t-transparent rounded-full"></div>
                    <p className="text-muted-foreground font-mono text-sm">Loading shared project...</p>
                </div>
            </div>
        );
    }

    if (error || !project) {
        return (
            <div className="flex h-screen w-full bg-background text-foreground items-center justify-center">
                <div className="flex flex-col items-center gap-6 max-w-md text-center p-8">
                    <div className="w-16 h-16 rounded-full bg-red-500/20 flex items-center justify-center">
                        <Icons.X size={32} className="text-red-400" />
                    </div>
                    <div>
                        <h2 className="text-2xl font-bold mb-2">Project Not Found</h2>
                        <p className="text-muted-foreground">
                            {error || 'This project may have been removed or is no longer public.'}
                        </p>
                    </div>
                    <button
                        onClick={onBack}
                        className="px-6 py-3 bg-primary text-primary-foreground font-medium rounded-full shadow-sm micro hover:bg-primary/90"
                    >
                        Go to Aether
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div className="flex flex-col h-screen w-full bg-background text-foreground">
            {/* Header */}
            <div className="h-16 border-b border-border flex items-center justify-between px-6 glass-strong shrink-0">
                <div className="flex items-center gap-4">
                    <button
                        onClick={onBack}
                        className="p-2 text-muted-foreground rounded-full micro hover:bg-muted hover:text-foreground"
                    >
                        <Icons.ChevronLeft size={20} />
                    </button>
                    <div>
                        <h1 className="text-lg font-semibold text-foreground">{project.name}</h1>
                        <p className="text-xs text-muted-foreground font-mono flex items-center gap-1">
                            <Icons.Globe size={12} />
                            Shared project
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-3">
                    {typedFiles.length > 0 && (
                        <button
                            onClick={handleDownloadZip}
                            className="px-4 py-2 bg-background rounded-full border border-border micro flex items-center gap-2 text-sm font-medium text-foreground shadow-sm disabled:opacity-50 hover:bg-muted"
                            disabled={isDownloading}
                            title="Download project as ZIP"
                        >
                            {isDownloading ? (
                                <>
                                    <Icons.Loader2 size={14} className="animate-spin" />
                                    Downloading...
                                </>
                            ) : (
                                <>
                                    <Icons.Download size={14} />
                                    Download ZIP
                                </>
                            )}
                        </button>
                    )}
                    <div className="group relative flex items-center gap-2 px-4 py-2 bg-background rounded-full border border-border micro cursor-pointer shadow-sm hover:bg-muted" onClick={onBack}>
                        <Logo className="w-4 h-4 relative z-10" />
                        <span className="text-xs font-medium text-muted-foreground relative z-10">Built with</span>
                        <span className="font-semibold text-sm tracking-tight text-foreground relative z-10">Aether</span>
                        <span className="rounded-full border border-border bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground relative z-10">Beta</span>
                    </div>
                </div>
            </div>

            {/* Preview Area */}
            <div className="flex-1 flex flex-col overflow-hidden" style={{ height: 'calc(100vh - 64px)' }}>
                {shouldRenderHtml ? (
                    <iframe
                        srcDoc={htmlPreview}
                        sandbox="allow-scripts allow-forms allow-modals"
                        className="w-full h-full border-none bg-white flex-1"
                        title={`Preview of ${project.name}`}
                    />
                ) : typedFiles.length > 0 ? (
                    <div className="flex-1 min-h-0 flex bg-background">
                        <div className="w-72 shrink-0 border-r border-border bg-card overflow-auto">
                            <div className="p-3 text-xs font-mono text-muted-foreground">Files</div>
                            <div className="px-2 pb-3 space-y-1">
                                {typedFiles.map((file) => (
                                    <button
                                        key={file.name}
                                        onClick={() => setActiveFileName(file.name)}
                                        className={`w-full text-left px-2 py-2 rounded-xl text-xs font-mono micro ${
                                            activeFileName === file.name
                                                ? 'bg-muted text-foreground'
                                                : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                                        }`}
                                    >
                                        {file.name}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="flex-1 min-h-0 overflow-auto bg-[#0c1216]">
                            <div className="px-4 py-3 border-b border-white/10 text-xs font-mono text-white/60">
                                {activeFileName || 'Select a file'}
                            </div>
                            <div className="h-full p-4">
                                <CodeBlock
                                    code={typedFiles.find((f) => f.name === activeFileName)?.content || ''}
                                    language={toCodeLanguage(typedFiles.find((f) => f.name === activeFileName)?.type)}
                                    wrapLongLines
                                />
                            </div>
                        </div>
                    </div>
                ) : (
                    <div className="flex items-center justify-center h-full text-muted-foreground">
                        <p>No preview available</p>
                    </div>
                )}
            </div>
        </div>
    );
};
