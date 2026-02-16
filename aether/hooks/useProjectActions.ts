import { useCallback } from 'react';
import type { Project } from '../types';
import { ViewState } from '../types';
import { createNewProject } from '../lib/app-content-helpers';
import { timeToNextPaint } from '../lib/perf';

type UseProjectActionsArgs = {
  projects: Project[];
  currentProjectId: string | null;
  createProject: (project: Partial<Project>) => Promise<Project>;
  deleteProject: (id: string) => Promise<void>;
  pinProject: (id: string) => Promise<void>;
  unpinProject: (id: string) => Promise<void>;
  setCurrentProjectId: (id: string | null) => void;
  setViewState: (view: ViewState) => void;
  setPreviewMode: (mode: 'preview' | 'design' | 'code') => void;
  setAutoFixCount: (value: number) => void;
};

export function useProjectActions({
  projects,
  currentProjectId,
  createProject,
  deleteProject,
  pinProject,
  unpinProject,
  setCurrentProjectId,
  setViewState,
  setPreviewMode,
  setAutoFixCount,
}: UseProjectActionsArgs) {
  const handleNewProject = useCallback(async () => {
    const newProjectData = createNewProject();

    try {
      const created = await createProject(newProjectData);
      setCurrentProjectId(created.id);
    } catch (error) {
      console.error('Failed to create project:', error);
    }

    setViewState(ViewState.BUILDING);
    setPreviewMode('preview');
    setAutoFixCount(0);
  }, [createProject, setAutoFixCount, setCurrentProjectId, setPreviewMode, setViewState]);

  const handleSelectProject = useCallback((id: string) => {
    timeToNextPaint('open_project', { projectId: id }, 2);
    setCurrentProjectId(id);
    const project = projects.find((p) => p.id === id);
    if (project && (project.previewCode || project.files.length > 0)) {
      setViewState(ViewState.BUILDING);
    } else {
      setViewState(ViewState.LANDING);
    }
    setAutoFixCount(0);
  }, [projects, setAutoFixCount, setCurrentProjectId, setViewState]);

  const handleDeleteProject = useCallback(async (id: string) => {
    try {
      await deleteProject(id);
    } catch (error) {
      console.error('Failed to delete project:', error);
    }

    if (currentProjectId === id) {
      setCurrentProjectId(null);
      setViewState(ViewState.LANDING);
    }
  }, [currentProjectId, deleteProject, setCurrentProjectId, setViewState]);

  const handlePinProject = useCallback(async (id: string, shouldPin: boolean) => {
    try {
      if (shouldPin) {
        await pinProject(id);
      } else {
        await unpinProject(id);
      }
    } catch (error) {
      console.error('Failed to pin/unpin project:', error);
    }
  }, [pinProject, unpinProject]);

  return {
    handleDeleteProject,
    handleNewProject,
    handlePinProject,
    handleSelectProject,
  };
}
