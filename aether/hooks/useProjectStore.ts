import { useCallback, useMemo } from 'react';
import type { Project } from '../types';
import { useLocalProjects } from './useLocalProjects';
import { useProjects } from './useProjects';

type UseProjectStoreArgs = {
    userId: string | undefined;
    userEmail?: string | null;
    isAuthenticated: boolean;
};

type UseProjectStoreReturn = {
    projects: Project[];
    loading: boolean;
    error: string | null;
    createProject: (project: Partial<Project>) => Promise<Project>;
    updateProject: (id: string, updates: Partial<Project>) => Promise<void>;
    deleteProject: (id: string) => Promise<void>;
    refreshProjects: () => Promise<void>;
    shareProject: (id: string) => Promise<string>;
    unshareProject: (id: string) => Promise<void>;
    pinProject: (id: string) => Promise<void>;
    unpinProject: (id: string) => Promise<void>;
};

export function useProjectStore({ userId, userEmail, isAuthenticated }: UseProjectStoreArgs): UseProjectStoreReturn {
    const cloud = useProjects(userId, userEmail);
    const local = useLocalProjects(!isAuthenticated);

    const active = useMemo(() => (isAuthenticated ? cloud : local), [cloud, isAuthenticated, local]);

    const createProject = useCallback(async (project: Partial<Project>) => {
        return isAuthenticated ? cloud.createProject(project) : local.createProject(project);
    }, [cloud, isAuthenticated, local]);

    const updateProject = useCallback(async (id: string, updates: Partial<Project>) => {
        return isAuthenticated ? cloud.updateProject(id, updates) : local.updateProject(id, updates);
    }, [cloud, isAuthenticated, local]);

    const deleteProject = useCallback(async (id: string) => {
        return isAuthenticated ? cloud.deleteProject(id) : local.deleteProject(id);
    }, [cloud, isAuthenticated, local]);

    const shareProject = useCallback(async (id: string) => {
        if (!isAuthenticated) throw new Error('Must be logged in to share projects');
        return cloud.shareProject(id);
    }, [cloud, isAuthenticated]);

    const unshareProject = useCallback(async (id: string) => {
        if (!isAuthenticated) throw new Error('Must be logged in to unshare projects');
        return cloud.unshareProject(id);
    }, [cloud, isAuthenticated]);

    const pinProject = useCallback(async (id: string) => {
        return isAuthenticated ? cloud.pinProject(id) : local.pinProject(id);
    }, [cloud, isAuthenticated, local]);

    const unpinProject = useCallback(async (id: string) => {
        return isAuthenticated ? cloud.unpinProject(id) : local.unpinProject(id);
    }, [cloud, isAuthenticated, local]);

    return {
        projects: active.projects,
        loading: active.loading,
        error: active.error,
        createProject,
        updateProject,
        deleteProject,
        refreshProjects: active.refreshProjects,
        shareProject,
        unshareProject,
        pinProject,
        unpinProject,
    };
}
