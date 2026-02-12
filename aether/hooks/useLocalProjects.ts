import { useCallback, useEffect, useState } from 'react';
import type { Project } from '../types';

const STORAGE_KEY = 'aether_projects';

type UseLocalProjectsReturn = {
    projects: Project[];
    loading: boolean;
    error: string | null;
    createProject: (project: Partial<Project>) => Promise<Project>;
    updateProject: (id: string, updates: Partial<Project>) => Promise<void>;
    deleteProject: (id: string) => Promise<void>;
    refreshProjects: () => Promise<void>;
    pinProject: (id: string) => Promise<void>;
    unpinProject: (id: string) => Promise<void>;
};

export function useLocalProjects(enabled: boolean): UseLocalProjectsReturn {
    const [projects, setProjects] = useState<Project[]>([]);
    const [loading, setLoading] = useState(enabled);
    const [error, setError] = useState<string | null>(null);
    const [loaded, setLoaded] = useState(false);

    useEffect(() => {
        if (!enabled) return;
        setLoading(true);
        setError(null);

        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (!raw) {
                setProjects([]);
            } else {
                const parsed: unknown = JSON.parse(raw);
                if (Array.isArray(parsed)) {
                    setProjects(parsed as Project[]);
                }
            }
        } catch (err) {
            console.error('Failed to parse projects from local storage', err);
            setError('Failed to load local projects.');
        } finally {
            setLoaded(true);
            setLoading(false);
        }
    }, [enabled]);

    useEffect(() => {
        if (!enabled) return;
        if (!loaded) return;
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(projects));
        } catch (err) {
            console.error('Failed to save projects to local storage', err);
        }
    }, [enabled, loaded, projects]);

    const createProject = useCallback(async (project: Partial<Project>): Promise<Project> => {
        const now = Date.now();
        const newProject: Project = {
            id: crypto.randomUUID(),
            name: project.name || 'Untitled Spark',
            lastModified: now,
            files: project.files || [],
            previewCode: project.previewCode || '',
            messages: project.messages || [],
            isPinned: project.isPinned,
            pinnedAt: project.pinnedAt,
        };
        setProjects((prev) => [newProject, ...prev]);
        return newProject;
    }, []);

    const updateProject = useCallback(async (id: string, updates: Partial<Project>) => {
        setProjects((prev) =>
            prev.map((p) => (p.id === id ? { ...p, ...updates, lastModified: Date.now() } : p))
        );
    }, []);

    const deleteProject = useCallback(async (id: string) => {
        setProjects((prev) => prev.filter((p) => p.id !== id));
    }, []);

    const refreshProjects = useCallback(async () => {
        if (!enabled) return;
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (!raw) {
                setProjects([]);
                return;
            }
            const parsed: unknown = JSON.parse(raw);
            if (Array.isArray(parsed)) {
                setProjects(parsed as Project[]);
            }
        } catch (err) {
            console.error('Failed to refresh local projects.', err);
        }
    }, [enabled]);

    const pinProject = useCallback(async (id: string) => {
        const pinnedAt = Date.now();
        setProjects((prev) =>
            prev.map((p) => (p.id === id ? { ...p, isPinned: true, pinnedAt } : p))
        );
    }, []);

    const unpinProject = useCallback(async (id: string) => {
        setProjects((prev) =>
            prev.map((p) => (p.id === id ? { ...p, isPinned: false, pinnedAt: undefined } : p))
        );
    }, []);

    return {
        projects,
        loading,
        error,
        createProject,
        updateProject,
        deleteProject,
        refreshProjects,
        pinProject,
        unpinProject,
    };
}

