import type { AIModel, AIProvider, File, GenerationStep, Message, Project, ViewState, ChatAttachment } from '../../types';
import type { ProjectVersion } from '../../hooks/useProjectVersions';

export interface ChatInterfaceProps {
    messages: Message[];
    onSendMessage: (content: string, attachments?: ChatAttachment[]) => void;
    viewState: ViewState;
    isLoading: boolean;
    generationSteps: GenerationStep[];
    projects?: Project[];
    onSelectProject?: (id: string) => void;
    onDeleteProject?: (id: string) => void;
    onPinProject?: (id: string, isPinned: boolean) => void;
    // Version history props
    versions?: ProjectVersion[];
    versionsLoading?: boolean;
    currentFiles?: File[];
    onHistoryClick?: () => void;
    onRevert?: (version: ProjectVersion) => void;
    showVersionHistory?: boolean;
    onCloseVersionHistory?: () => void;
    onPreviewVersion?: (version: ProjectVersion | null) => void;
    previewingVersionId?: string | null;
    // User info
    userEmail?: string | null;
    // Build plan/summary for display
    buildPlan?: string;
    buildSummary?: string;
    // Error handling
    pendingError?: string | null;
    onAutoFix?: (error: string) => void;
    onDismissError?: () => void;
    isAutoFixing?: boolean; // Hide Aether label during auto-fix
    generationError?: string | null;
    onRetryGeneration?: () => void;
    onDismissGenerationError?: () => void;
    // Model selection
    selectedModel?: AIModel;
    onSelectModel?: (model: AIModel) => void;
    configuredProviders?: Record<AIProvider, boolean>;
    onApiKeysClick?: () => void;
    // Edit message
    onEditMessage?: (messageId: string, newContent: string) => void;
    inputPlaceholder?: string;
    quickPrompts?: string[];
}
