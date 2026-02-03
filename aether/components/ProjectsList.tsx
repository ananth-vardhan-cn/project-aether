import React, { useMemo, useEffect, useRef } from 'react';
import { Project } from '../types';
import { Icons } from './ui/Icons';
import { compareProjectsPinnedFirst } from '../lib/projectsSort';

interface ProjectsListProps {
    projects: Project[];
    currentProjectId: string | null;
    onSelectProject: (id: string) => void;
    onNewProject: () => void;
    onDeleteProject?: (id: string) => void;
    onPinProject?: (id: string, isPinned: boolean) => void;
    onClose: () => void;
}

export const ProjectsList: React.FC<ProjectsListProps> = ({
    projects,
    currentProjectId,
    onSelectProject,
    onNewProject,
    onDeleteProject,
    onPinProject,
    onClose,
}) => {
    const selectedRef = useRef<HTMLDivElement>(null);

    // Sort projects: pinned first (by pinnedAt desc), then unpinned (by lastModified desc)
    const sortedProjects = useMemo(() => {
        return [...projects].sort(compareProjectsPinnedFirst);
    }, [projects]);

    // Scroll to selected project when component mounts
    useEffect(() => {
        // Use a small delay to ensure the DOM is ready
        const timer = setTimeout(() => {
            if (selectedRef.current && scrollContainerRef.current && currentProjectId) {
                const container = scrollContainerRef.current;
                const element = selectedRef.current;
                const containerRect = container.getBoundingClientRect();
                const elementRect = element.getBoundingClientRect();

                // Calculate scroll position to center the element
                const scrollTop = element.offsetTop - container.offsetTop - (containerRect.height / 2) + (elementRect.height / 2);
                container.scrollTo({ top: Math.max(0, scrollTop), behavior: 'smooth' });
            }
        }, 100);
        return () => clearTimeout(timer);
    }, [currentProjectId]);

    const scrollContainerRef = useRef<HTMLDivElement>(null);

    return (
        <div className="flex flex-col h-full bg-background text-foreground animate-in slide-in-from-left-5 duration-300">
            {/* List */}
            <div ref={scrollContainerRef} className="flex-1 overflow-y-auto p-2 sidebar-scroll">
                <button
                    onClick={() => { onNewProject(); onClose(); }}
                    className="w-full flex items-center gap-3 p-3 mb-2 rounded-2xl bg-card border border-border hover:bg-muted text-left group micro shadow-sm"
                >
                    <div className="p-2 bg-muted rounded-xl text-primary group-hover:scale-[1.04] micro">
                        <Icons.Plus size={18} />
                    </div>
                    <div>
                        <div className="font-semibold text-sm text-foreground">New Project</div>
                        <div className="text-[11px] text-muted-foreground">Start a fresh idea</div>
                    </div>
                </button>

                {sortedProjects.length === 0 ? (
                    <div className="text-center py-10 px-4">
                        <div className="w-12 h-12 bg-card border border-border rounded-full flex items-center justify-center mx-auto mb-3 text-muted-foreground shadow-sm">
                            <Icons.Layout size={24} />
                        </div>
                        <p className="text-muted-foreground text-sm">No projects yet.</p>
                    </div>
                ) : (
                    <div className="space-y-1">
                        {sortedProjects.map((project) => (
                            <div
                                key={project.id}
                                ref={currentProjectId === project.id ? selectedRef : null}
                                onClick={() => { onSelectProject(project.id); onClose(); }}
                                className={`group flex items-center gap-3 p-3 rounded-2xl cursor-pointer border micro ${currentProjectId === project.id
                                    ? 'bg-card border-border shadow-sm'
                                    : 'border-transparent hover:bg-muted hover:border-border'
                                    }`}
                            >
                                <div className={`p-2 rounded-xl border ${currentProjectId === project.id
                                    ? 'bg-muted border-border text-primary'
                                    : 'bg-card border-border text-muted-foreground group-hover:text-foreground'
                                    }`}>
                                    <Icons.Layout size={18} />
                                </div>
                                <div className="flex-1 min-w-0">
                                    <div className={`font-medium text-sm truncate ${currentProjectId === project.id ? 'text-foreground' : 'text-muted-foreground group-hover:text-foreground'
                                        }`}>
                                        {project.name}
                                    </div>
                                    <div className="text-[10px] text-muted-foreground font-mono truncate">
                                        {new Date(project.lastModified).toLocaleDateString()}
                                    </div>
                                </div>

                                {/* Pin Button */}
                                {onPinProject && (
                                    <button
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            onPinProject(project.id, !project.isPinned);
                                        }}
                                        className={`p-2 rounded-full micro ${project.isPinned
                                            ? 'text-foreground bg-muted opacity-100'
                                            : 'opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-foreground hover:bg-muted'
                                            }`}
                                        title={project.isPinned ? 'Unpin project' : 'Pin project'}
                                    >
                                        <Icons.Pin size={14} className={project.isPinned ? 'fill-current' : ''} />
                                    </button>
                                )}

                                {onDeleteProject && (
                                    <button
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            if (confirm('Delete this project?')) {
                                                onDeleteProject(project.id);
                                            }
                                        }}
                                        className="opacity-0 group-hover:opacity-100 p-2 hover:bg-red-500/10 text-muted-foreground hover:text-red-500 rounded-full micro"
                                    >
                                        <Icons.Trash size={14} />
                                    </button>
                                )}
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
};
