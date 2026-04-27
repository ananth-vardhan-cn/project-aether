'use client';

import React, { startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { ChatInterface } from './components/ChatInterface';
import { PerfOverlay } from './components/PerfOverlay';
import { AI_MODELS, type AIModel, type ChatAttachment, ViewState } from './types';
import { useAuth } from './hooks/useAuth';
import { useProjectStore } from './hooks/useProjectStore';
import { useProviderAccess } from './hooks/useProviderAccess';
import type { PendingPrompt } from './BuildingWorkspace';
import { timeToNextPaint } from './lib/perf';

const AuthModal = dynamic(() => import('./components/AuthModal').then((mod) => mod.AuthModal), { ssr: false });
const SharedProjectView = dynamic(() => import('./components/SharedProjectView').then((mod) => mod.SharedProjectView), { ssr: false });

const BuildingWorkspace = dynamic(
  () => import('./BuildingWorkspace').then((mod) => mod.BuildingWorkspace),
  { ssr: false }
);

export default function App() {
  const {
    user,
    session,
    profile,
    loading: authLoading,
    authRedirectFeedback,
    signIn,
    signUp,
    signInWithGoogle,
    resendConfirmationEmail,
    requestPasswordReset,
    isAuthenticated,
    clearAuthRedirectFeedback,
  } = useAuth();
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [sharedProjectId, setSharedProjectId] = useState<string | null>(null);

  const {
    projects,
    createProject,
    updateProject,
    deleteProject,
    refreshProjects,
    shareProject,
    unshareProject,
    pinProject,
    unpinProject,
  } = useProjectStore({ userId: user?.id, userEmail: user?.email, isAuthenticated });

  const { configuredProviders } = useProviderAccess();

  const [viewState, setViewState] = useState<ViewState>(ViewState.LANDING);
  const previousViewStateRef = useRef<ViewState>(ViewState.LANDING);
  const [currentProjectId, setCurrentProjectId] = useState<string | null>(null);
  const [hasMountedBuildingView, setHasMountedBuildingView] = useState(false);
  const shouldRenderBuildingView = viewState === ViewState.BUILDING || hasMountedBuildingView;

  const [selectedModel, setSelectedModel] = useState<AIModel>(AI_MODELS[1]); // Default to Gemini 3 Flash
  const [pendingPrompt, setPendingPrompt] = useState<PendingPrompt | null>(null);
  const isFreePlan = useMemo(() => {
    const tier = String(profile?.subscriptionTier || '').trim().toLowerCase();
    const status = String(profile?.subscriptionStatus || '').trim().toLowerCase();
    const paidTiers = new Set(['pro', 'plus', 'max', 'ultra', 'elite']);
    return !(status === 'active' && paidTiers.has(tier));
  }, [profile?.subscriptionStatus, profile?.subscriptionTier]);

  useEffect(() => {
    if (viewState === ViewState.BUILDING && !hasMountedBuildingView) {
      setHasMountedBuildingView(true);
    }
  }, [hasMountedBuildingView, viewState]);

  useEffect(() => {
    const previous = previousViewStateRef.current;
    if (previous === viewState) return;
    previousViewStateRef.current = viewState;
    timeToNextPaint('studio:view_switch', { from: previous, to: viewState }, 2);
  }, [viewState]);

  useEffect(() => {
    // Ensure BUILDING workspace mounts when arriving via deep link (project/remix/cms/etc).
    const urlParams = new URLSearchParams(window.location.search);
    const shareId = urlParams.get('share');
    if (shareId) {
      setSharedProjectId(shareId);
      return;
    }

    const wantsBuilding = Boolean(
      String(urlParams.get('project') || '').trim()
      || String(urlParams.get('remixTemplate') || '').trim()
      || String(urlParams.get('remixPrompt') || '').trim()
      || urlParams.get('cms') === '1'
      || String(urlParams.get('page') || '').trim()
      || String(urlParams.get('cmsInvite') || '').trim()
    );
    if (wantsBuilding) {
      setViewState(ViewState.BUILDING);
      setHasMountedBuildingView(true);
    }
  }, []);

  useEffect(() => {
    if (!authRedirectFeedback || isAuthenticated) return;
    setShowAuthModal(true);
  }, [authRedirectFeedback, isAuthenticated]);

  useEffect(() => {
    if (typeof window === 'undefined' || isAuthenticated) return;

    const url = new URL(window.location.href);
    if (url.pathname !== '/studio') return;
    if (url.searchParams.get('auth') !== 'signin') return;

    setShowAuthModal(true);
    url.searchParams.delete('auth');
    window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
  }, [isAuthenticated]);

  const handleLandingSendMessage = useCallback((content: string, attachments?: ChatAttachment[]) => {
    // Preserve prior behavior: unauthenticated users see auth modal without switching views.
    if (!isAuthenticated) {
      setShowAuthModal(true);
      return;
    }

    startTransition(() => {
      setPendingPrompt({ content, attachments });
      setViewState(ViewState.BUILDING);
    });
  }, [isAuthenticated]);

  const handleLandingSelectProject = useCallback((id: string) => {
    startTransition(() => {
      setCurrentProjectId(id);
      setViewState(ViewState.BUILDING);
    });
  }, []);

  const handleLandingDeleteProject = useCallback((id: string) => {
    void deleteProject(id);
  }, [deleteProject]);

  const handleLandingPinProject = useCallback((id: string, isPinned: boolean) => {
    void (isPinned ? pinProject(id) : unpinProject(id));
  }, [pinProject, unpinProject]);

  if (authLoading) {
    return (
      <div className="bg-[#0a0a0a] text-foreground flex h-full w-full items-center justify-center">
        <div className="border-primary animate-spin h-8 w-8 rounded-full border-2 border-t-transparent"></div>
      </div>
    );
  }

  if (sharedProjectId) {
    return (
      <SharedProjectView
        shareId={sharedProjectId}
        onBack={() => {
          setSharedProjectId(null);
          window.history.replaceState({}, '', window.location.pathname);
        }}
      />
    );
  }

  return (
    <div className="bg-[#0a0a0a] text-foreground flex h-full w-full overflow-hidden font-sans selection:bg-primary selection:text-primary-foreground">
      <PerfOverlay />

      {showAuthModal ? (
        <AuthModal
          isOpen={showAuthModal}
          onClose={() => setShowAuthModal(false)}
          onSignIn={signIn}
          onSignUp={signUp}
          onGoogleSignIn={signInWithGoogle}
          onResendConfirmationEmail={resendConfirmationEmail}
          onRequestPasswordReset={requestPasswordReset}
          authRedirectFeedback={authRedirectFeedback}
          onClearAuthRedirectFeedback={clearAuthRedirectFeedback}
        />
      ) : null}

      <div className="flex-1 flex flex-col md:flex-row overflow-hidden">
        <div
          className="flex flex-col w-full h-full"
          style={{ display: viewState === ViewState.LANDING ? 'flex' : 'none' }}
          aria-hidden={viewState !== ViewState.LANDING}
        >
          <ChatInterface
            messages={[]}
            onSendMessage={handleLandingSendMessage}
            viewState={ViewState.LANDING}
            isLoading={false}
            generationSteps={[]}
            projects={projects}
            onSelectProject={handleLandingSelectProject}
            onDeleteProject={handleLandingDeleteProject}
            onPinProject={handleLandingPinProject}
            selectedModel={selectedModel}
            onSelectModel={setSelectedModel}
            configuredProviders={configuredProviders}
            isFreePlan={isFreePlan}
          />
        </div>

        {shouldRenderBuildingView ? (
          <BuildingWorkspace
            user={user}
            session={session}
            authLoading={authLoading}
            isAuthenticated={isAuthenticated}
            projects={projects}
            createProject={createProject}
            updateProject={updateProject}
            deleteProject={deleteProject}
            refreshProjects={refreshProjects}
            shareProject={shareProject}
            unshareProject={unshareProject}
            pinProject={pinProject}
            unpinProject={unpinProject}
            viewState={viewState}
            setViewState={setViewState}
            currentProjectId={currentProjectId}
            setCurrentProjectId={setCurrentProjectId}
            selectedModel={selectedModel}
            setSelectedModel={setSelectedModel}
            configuredProviders={configuredProviders}
            isFreePlan={isFreePlan}
            onAuthClick={() => setShowAuthModal(true)}
            pendingPrompt={pendingPrompt}
            consumePendingPrompt={() => setPendingPrompt(null)}
          />
        ) : null}
      </div>
    </div>
  );
}
