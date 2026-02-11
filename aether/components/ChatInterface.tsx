import React, { useState, useRef, useEffect } from 'react';
import { Message, MessageRole, ViewState, GenerationStep, Project, File, AIModel, AIProvider, AI_MODELS, type ChatAttachment } from '../types';
import { Icons } from './ui/Icons';
import { sanitizePrompt, getPromptLimits } from '../lib/sanitize';
import { compareProjectsPinnedFirst } from '../lib/projectsSort';
import { ProjectVersion } from '../hooks/useProjectVersions';
import { BuildSummaryCard, PersistedActionsCard } from './BuildCard';
import { AnimatePresence, motion } from 'framer-motion';
import { AssistantMessageActions } from './chat/AssistantMessageActions';
import { SystemErrorCard } from './chat/SystemErrorCard';
import { VersionHistoryView } from './chat/VersionHistoryView';
import { ChatInputBox } from './chat/ChatInputBox';

const LIMITS = getPromptLimits();
const MAX_INPUT_CHARS = LIMITS.maxInputLength;
const MAX_CONTEXT_CHARS = LIMITS.maxContextLength;

interface ChatInterfaceProps {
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
    isAutoFixing?: boolean;  // Hide Aether label during auto-fix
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

const PLACEHOLDER_PROMPTS = [
    "Build a SaaS landing page for an AI startup...",
    "Create a crypto trading dashboard with dark mode...",
    "Design a portfolio website for a creative agency..."
];

export const ChatInterface: React.FC<ChatInterfaceProps> = (props) => {
    const {
        messages,
        onSendMessage,
        viewState,
        isLoading,
        generationSteps,
        projects = [],
        onSelectProject,
        onDeleteProject,
        onPinProject,
        versions = [],
        versionsLoading = false,
        currentFiles = [],
        onRevert,
        showVersionHistory = false,
        onPreviewVersion,
        previewingVersionId = null,
        buildPlan = '',
        pendingError = null,
        onAutoFix,
        onDismissError,
        isAutoFixing = false,
        generationError = null,
        onRetryGeneration,
        onDismissGenerationError,
        selectedModel = AI_MODELS[0],
        onSelectModel,
        configuredProviders = { gemini: true, anthropic: false, openai: false },
        onApiKeysClick,
        onEditMessage,
        inputPlaceholder,
        quickPrompts = [],
    } = props;
    const [input, setInput] = useState('');
    const [placeholderIndex, setPlaceholderIndex] = useState(0);
    const [editingMessage, setEditingMessage] = useState<{ id: string; content: string } | null>(null);
    const [editText, setEditText] = useState('');
    const [expandedUserMessages, setExpandedUserMessages] = useState<Record<string, boolean>>({});
    const scrollRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (scrollRef.current && viewState === ViewState.BUILDING) {
            scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        }
    }, [messages, generationSteps, isLoading, viewState]);

    // Rotate placeholder prompts
    useEffect(() => {
        const interval = setInterval(() => {
            setPlaceholderIndex((prev) => (prev + 1) % PLACEHOLDER_PROMPTS.length);
        }, 3000);
        return () => clearInterval(interval);
    }, []);

    const handleSend = (override?: string, attachments?: ChatAttachment[]) => {
        const nextInput = override ?? input;
        if (!nextInput.trim() || isLoading) return;

        // Pre-validate
        const result = sanitizePrompt(nextInput);
        if (!result.isValid) {
            alert(result.error);
            return;
        }

        onSendMessage(result.sanitizedPrompt, attachments);
        setInput('');
    };

    const getMessageStyles = (role: MessageRole) => { 
        switch (role) { 
            case MessageRole.USER: 
                return { 
                    container: 'flex-row-reverse', 
                    bubble: 'bg-muted text-foreground rounded-2xl border border-border', 
                }; 
            case MessageRole.SYSTEM: 
                return { 
                    container: 'flex-row', 
                    bubble: 'bg-amber-500/10 border border-amber-500/20 text-amber-700 dark:text-amber-200 rounded-2xl rounded-tl-sm', 
                }; 
            default: // ASSISTANT 
                return { 
                    container: 'flex-row', 
                    bubble: 'bg-card text-card-foreground rounded-2xl shadow-sm', 
                }; 
        } 
    }; 

    // Check if this is the first assistant message in the conversation
    const isFirstAssistantMessage = (index: number) => {
        for (let i = 0; i < index; i++) {
            if (messages[i].role === MessageRole.ASSISTANT) return false;
        }
        return messages[index]?.role === MessageRole.ASSISTANT;
    };

    // ----------------------------------------------------------------------
    // VIEW: LANDING (Hero Input)
    // ----------------------------------------------------------------------
    if (viewState === ViewState.LANDING) {
        return (
            <div className="flex-1 flex flex-col h-full w-full overflow-y-scroll custom-scrollbar bg-transparent relative selection:bg-primary selection:text-primary-foreground">

                {/* Subtle glassy spotlight */}
                <div className="absolute inset-0 overflow-hidden pointer-events-none select-none">
                    <div
                        className="absolute -top-24 left-1/2 -translate-x-1/2 h-[440px] w-[760px] rounded-[999px] opacity-45 blur-3xl"
                        style={{
                            background: 'radial-gradient(circle at 30% 30%, var(--bg-spot-1), transparent 60%), radial-gradient(circle at 70% 10%, var(--bg-spot-2), transparent 60%)',
                        }}
                    />
                </div>

	                {/* HERO SECTION - Leave a small peek for projects below */}
	                <div className="min-h-[calc(100vh-140px)] flex flex-col items-center justify-center p-6 relative z-10">

                    <div className="w-full max-w-3xl flex flex-col items-center gap-6 -mt-12">


                        {/* Hero Text */}
                        <motion.div
                            initial={{ opacity: 0, y: 20, filter: "blur(10px)" }}
                            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                            transition={{ duration: 0.8, ease: "easeOut", delay: 0.2 }}
                            className="space-y-4 text-center"
                        >
                            <h1 className="text-3xl md:text-4xl lg:text-5xl font-bold tracking-tight text-foreground">
                                What will you <span className="bg-clip-text text-transparent bg-gradient-to-t from-primary to-foreground italic pl-1 pr-3 mr-1">build</span> today?
                            </h1>
                            <p className="text-lg text-muted-foreground max-w-xl mx-auto leading-relaxed font-medium">
                                Create stunning apps & websites by chatting with AI.
                            </p>
                        </motion.div>

                        {/* Main Input Box */}
                        <motion.div
                            initial={{ y: -20 }}
                            animate={{ y: 0 }}
                            transition={{ duration: 0.8, ease: "easeOut", delay: 0.4 }}
                            className="w-full max-w-2xl relative group mt-4"
                        >
                            <ChatInputBox
                                value={input}
                                onChange={setInput}
                                onSend={(value, attachments) => handleSend(value, attachments)}
                                placeholder={inputPlaceholder || PLACEHOLDER_PROMPTS[placeholderIndex]}
                                maxInputChars={MAX_INPUT_CHARS}
                                maxContextChars={MAX_CONTEXT_CHARS}
                                isLoading={isLoading}
                                projects={projects}
                                currentFiles={currentFiles}
                                selectedModel={selectedModel}
                                onSelectModel={(model) => onSelectModel?.(model)}
                                configuredProviders={configuredProviders}
                                onApiKeysClick={onApiKeysClick}
                                variant='hero'
                            />
                        </motion.div>

                    </div>
                </div>

	                {/* PROJECTS SECTION (Below Fold) */}
	                {
	                    projects.filter(p => p.files.length > 0 || p.previewCode).length > 0 && (
	                        <div id="masterpieces" className="w-full max-w-7xl mx-auto px-6 pb-24 pt-3">
                                <div className="mb-3 flex items-end justify-between gap-4">
                                    <div className="min-w-0">
                                        <p className="text-xs font-semibold tracking-wide text-muted-foreground">
                                            PROJECTS
                                        </p>
                                    </div>
                                </div>
	
	                                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
	                                    {[...projects]
	                                        .filter(p => p.files.length > 0 || p.previewCode)
                                        .sort(compareProjectsPinnedFirst)
                                        .map((project, index) => (
                                            <motion.div
                                                key={project.id}
                                                initial={{ opacity: 0, y: 20 }}
                                                whileInView={{ opacity: 1, y: 0 }}
                                            viewport={{ once: true, margin: "-50px" }}
                                            transition={{ duration: 0.5, delay: index * 0.1 }}
                                            className="group relative flex flex-col h-[320px] overflow-hidden rounded-2xl glass-strong glass-border glass-shadow micro hover:-translate-y-0.5"
                                        >
                                            {/* Project Preview */}
                                            <div
                                                onClick={() => onSelectProject && onSelectProject(project.id)}
                                                className="relative h-[65%] w-full overflow-hidden bg-muted border-b border-border cursor-pointer"
                                            >
                                                {project.previewCode ? (
                                                    <div className="w-full h-full relative pointer-events-none select-none">
                                                        <iframe
                                                            srcDoc={project.previewCode}
                                                            sandbox="allow-scripts"
                                                            className="w-full h-full border-none bg-white"
                                                            tabIndex={-1}
                                                            loading="lazy"
                                                            title={`Preview of ${project.name}`}
                                                        />
                                                        {/* Overlay to ensure clicks go to parent */}
                                                        <div className="absolute inset-0 bg-transparent"></div>
                                                    </div>
                                                ) : (
                                                    <div className="flex items-center justify-center h-full text-muted-foreground">
                                                        <Icons.Layout size={48} />
                                                    </div>
                                                )}
                                            </div>

                                            {/* Project Info */}
                                            <div className="flex-1 p-5 flex flex-col justify-between">
                                                <div className="flex items-start justify-between gap-2">
                                                    <div onClick={() => onSelectProject && onSelectProject(project.id)} className="cursor-pointer">
                                                        <h3 className="text-lg font-bold text-foreground leading-tight line-clamp-1 micro">
                                                            {project.name}
                                                        </h3>
                                                        <p className="text-xs text-muted-foreground font-mono mt-1">
                                                            {new Date(project.lastModified).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                                                        </p>
                                                    </div>

                                                    <div className="flex items-center gap-1">
                                                        {/* Pin Button */}
                                                        {onPinProject && (
                                                            <button
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    onPinProject(project.id, !project.isPinned);
                                                                }}
                                                                className={`p-2 rounded-lg micro ${project.isPinned
                                                                    ? 'text-foreground bg-muted'
                                                                    : 'text-muted-foreground hover:text-foreground hover:bg-muted opacity-0 group-hover:opacity-100'
                                                                    }`}
                                                                title={project.isPinned ? 'Unpin Project' : 'Pin Project'}
                                                            >
                                                                <Icons.Pin size={16} className={project.isPinned ? 'fill-current' : ''} />
                                                            </button>
                                                        )}

                                                        {onDeleteProject && (
                                                            <button
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    onDeleteProject(project.id);
                                                                }}
                                                                className="p-2 text-muted-foreground hover:text-red-500 hover:bg-red-500/10 rounded-lg micro opacity-0 group-hover:opacity-100"
                                                                title="Delete Project"
                                                            >
                                                                <Icons.Trash size={16} />
                                                            </button>
                                                        )}
                                                    </div>
                                                </div>

                                                <div
                                                    onClick={() => onSelectProject && onSelectProject(project.id)}
                                                    className="flex items-center justify-between mt-2 cursor-pointer"
                                                >
                                                    <div className="flex items-center gap-2 text-xs font-mono text-muted-foreground uppercase tracking-wider">
                                                        <Icons.FileGeneric size={12} />
                                                        <span>{project.files.length} Files</span>
                                                    </div>
                                                    <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center group-hover:bg-primary group-hover:text-primary-foreground text-muted-foreground micro">
                                                        <Icons.ChevronRight size={14} />
                                                    </div>
                                                </div>
                                            </div>
                                        </motion.div>
                                    ))}
                            </div>
                        </div>
                    )
                }
            </div >
        );
    }

    // ----------------------------------------------------------------------
    // VIEW: SIDEBAR CHAT (Building Mode) 
    // ---------------------------------------------------------------------- 
    return ( 
        <div className="flex flex-col h-full w-full bg-background text-foreground relative z-20"> 
 
            {/* Version History View OR Messages Area */} 
            {showVersionHistory ? ( 
                <VersionHistoryView 
                    versions={versions}
                    versionsLoading={versionsLoading}
                    currentFiles={currentFiles}
                    onRevert={onRevert}
                    onPreviewVersion={onPreviewVersion}
                    previewingVersionId={previewingVersionId}
                />
            ) : (
                <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-2 scrollbar-hide pb-32"> 
                    {/* Empty state placeholder when no messages */} 
                    {messages.length === 0 && !isLoading && ( 
                        <div className="flex-1 flex flex-col items-center justify-center h-full text-center py-16"> 
                            <p className="text-sm text-muted-foreground max-w-xs leading-relaxed"> 
                                Describe what you want to create, and Aether will generate a live preview of your app. 
                            </p> 
                        </div> 
                    )} 

                    {messages.map((msg, index) => {
                        const style = getMessageStyles(msg.role);
                        const showAetherLabel = isFirstAssistantMessage(index);

                        return (
                            <React.Fragment key={msg.id}>
                                {/* User message - no avatar, right-aligned */}
                                {msg.role === MessageRole.USER && (
                                    <div className="flex flex-col items-end animate-in fade-in slide-in-from-bottom-2 duration-300 group/usermsg">
                                        {/* Inline Edit Card - styled like modal but inline */}
                                        {editingMessage?.id === msg.id ? ( 
                                            <motion.div 
                                                initial={{ opacity: 0, scale: 0.98 }} 
                                                animate={{ opacity: 1, scale: 1 }} 
                                                className="w-full glass-strong glass-border glass-shadow rounded-2xl overflow-hidden" 
                                            > 
                                                {/* Header */} 
                                                <div className="flex items-center justify-between px-5 py-3 border-b border-border"> 
                                                    <h3 className="text-sm font-semibold text-foreground">Edit Message</h3> 
                                                    <button 
                                                        onClick={() => { 
                                                            setEditingMessage(null); 
                                                            setEditText(''); 
                                                        }} 
                                                        className="p-2 text-muted-foreground hover:text-foreground hover:bg-muted rounded-full micro" 
                                                    > 
                                                        <Icons.X size={16} /> 
                                                    </button> 
                                                </div> 
 
                                                {/* Content */} 
                                                <div className="p-4"> 
                                                    <p className="text-xs text-muted-foreground mb-3"> 
                                                        Editing will remove all responses after this and regenerate. 
                                                    </p> 
                                                    <textarea 
                                                        value={editText} 
                                                        onChange={(e) => setEditText(e.target.value)} 
                                                        className="w-full rounded-2xl border border-border bg-background p-4 text-foreground text-sm resize-none outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 min-h-[100px] max-h-[250px] micro" 
                                                        placeholder="Edit your message..." 
                                                        autoFocus 
                                                        onKeyDown={(e) => { 
                                                            if (e.key === 'Escape') { 
                                                                setEditingMessage(null);
                                                                setEditText('');
                                                            }
                                                        }}
                                                    />
                                                </div> 
 
                                                {/* Footer */} 
                                                <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-border bg-background/40"> 
                                                    <button 
                                                        onClick={() => { 
                                                            setEditingMessage(null); 
                                                            setEditText(''); 
                                                        }} 
                                                        className="px-4 py-2 text-sm font-medium text-foreground bg-background border border-border rounded-full shadow-sm micro hover:bg-muted" 
                                                    > 
                                                        Cancel 
                                                    </button> 
                                                    <button 
                                                        onClick={() => { 
                                                            if (editingMessage && editText.trim() && onEditMessage) { 
                                                                onEditMessage(editingMessage.id, editText.trim());
                                                                setEditingMessage(null);
                                                                setEditText('');
                                                            }
                                                        }} 
                                                        disabled={!editText.trim() || editText.trim() === msg.content} 
                                                        className="px-4 py-2 text-sm font-medium bg-primary text-primary-foreground rounded-full hover:bg-primary/90 micro disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5 shadow-sm active:scale-[0.98]" 
                                                    > 
                                                        <Icons.Refresh size={12} /> 
                                                        Revert & Send 
                                                    </button> 
                                                </div> 
                                            </motion.div>
                                        ) : (
                                            <>
                                                <div className={`px-8 py-3.5 text-sm leading-relaxed ${style.bubble}`}>
                                                    {(() => {
                                                        const isExpanded = Boolean(expandedUserMessages[msg.id]);
                                                        const lineCount = String(msg.content || '').split(/\r?\n/).length;
                                                        const canExpand = lineCount > 4 || String(msg.content || '').length > 280;
                                                        const textClassName = `${isExpanded || !canExpand ? '' : 'line-clamp-4 '}whitespace-pre-wrap`;

                                                        return (
                                                            <>
                                                                <div className={textClassName}>
                                                                    {msg.content}
                                                                </div>
                                                                {canExpand ? (
                                                                    <div className="mt-2 flex justify-end">
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => {
                                                                                setExpandedUserMessages((prev) => ({
                                                                                    ...prev,
                                                                                    [msg.id]: !isExpanded,
                                                                                }));
                                                                            }}
                                                                            className="rounded-full border border-black/20 px-2 py-1 text-xs font-semibold text-black hover:border-black/30 hover:bg-black/5 hover:text-black/80 dark:border-white/15 dark:text-white dark:hover:border-white/25 dark:hover:bg-white/5 dark:hover:text-white/80 micro"
                                                                            aria-expanded={isExpanded}
                                                                        >
                                                                            {isExpanded ? 'Show less' : 'Show more'}
                                                                        </button>
                                                                    </div>
                                                                ) : null}
                                                            </>
                                                        );
                                                    })()}
                                                </div>
                                                {msg.attachments?.length ? (
                                                    <div className='mt-2 flex flex-wrap justify-end gap-2'>
                                                        {msg.attachments.slice(0, 6).map((att) => (
                                                            <a
                                                                key={att.id}
                                                                href={att.url}
                                                                target='_blank'
                                                                rel='noreferrer'
                                                                className='group overflow-hidden rounded-xl border border-border bg-muted hover:bg-muted/70 micro'
                                                                title={att.name}
                                                            >
                                                                {att.kind === 'image' ? (
                                                                    // eslint-disable-next-line @next/next/no-img-element
                                                                    <img src={att.url} alt={att.name} className='h-16 w-24 object-cover' />
                                                                ) : (
                                                                    <div className='flex items-center gap-2 px-3 py-2 text-xs text-foreground'>
                                                                        <Icons.FileGeneric size={14} className='text-muted-foreground' />
                                                                        <span className='max-w-[220px] truncate font-medium'>{att.name}</span>
                                                                    </div>
                                                                )}
                                                            </a>
                                                        ))}
                                                        {msg.attachments.length > 6 ? (
                                                            <div className='px-3 py-2 text-xs text-muted-foreground rounded-xl border border-border bg-muted'>
                                                                +{msg.attachments.length - 6} more
                                                            </div>
                                                        ) : null}
                                                    </div>
                                                ) : null}
                                                {/* Action buttons - appear on hover */}
                                                <div className="flex items-center gap-1 mt-1 opacity-0 group-hover/usermsg:opacity-100 transition-all">
                                                    {/* Edit button */}
                                                    <button
                                                        onClick={() => {
                                                            setEditingMessage({ id: msg.id, content: msg.content });
                                                            setEditText(msg.content);
                                                        }}
                                                        className="p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted rounded-lg micro"
                                                        title="Edit message"
                                                        disabled={isLoading}
                                                    >
                                                        <Icons.Edit size={16} />
                                                    </button>
                                                    {/* Copy button */}
                                                    <button
                                                        onClick={async () => {
                                                            await navigator.clipboard.writeText(msg.content);
                                                        }}
                                                        className="p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted rounded-lg micro"
                                                        title="Copy message"
                                                    >
                                                        <Icons.Copy size={16} />
                                                    </button>
                                                </div>
                                            </>
                                        )}
                                    </div>
                                )}

                                {/* System message */}
                                {msg.role === MessageRole.SYSTEM && (
                                    <>
                                        {msg.isError ? (
                                            // Pass isFixing only for the last system error message when auto-fixing
                                            <SystemErrorCard
                                                error={msg.content}
                                                isFixing={isAutoFixing && isLoading && index === messages.length - 1}
                                            />
                                        ) : (
                                            <div className="flex animate-in fade-in slide-in-from-bottom-2 duration-300">
                                                <div className={`max-w-[85%] p-3.5 text-sm leading-relaxed ${style.bubble}`}>
                                                    {msg.content}
                                                </div>
                                            </div>
                                        )}
                                    </>
                                )}

                                {/* Assistant message - with Aether label on first message */}
                                {msg.role === MessageRole.ASSISTANT && (
                                    <div className="animate-in fade-in slide-in-from-bottom-2 duration-300 group/assistant">
                                        {/* Aether label - only on first assistant message */} 
                                        {showAetherLabel && ( 
                                            <div className="flex items-center gap-2 mb-2"> 
                                                <span className="text-base font-semibold tracking-tight text-foreground">Aether</span> 
                                            </div> 
                                        )} 
                                        {/* Thinking Time - only if available */} 
                                        {msg.thinkingTime && ( 
                                            <div className="flex items-center gap-1.5 mb-2 text-xs text-muted-foreground font-mono"> 
                                                <Icons.Lightbulb size={12} /> 
                                                <span>Thought for {msg.thinkingTime}s</span> 
                                            </div> 
                                        )} 

                                        {/* Message content */}
                                        <div className={`text-sm leading-relaxed ${style.bubble}`}>
                                            {msg.content}
                                        </div>

                                        {/* Show persisted actions for this message */}
                                        {msg.actions && msg.actions.length > 0 && (
                                            <div className="mt-3">
                                                <PersistedActionsCard actions={msg.actions} tokenCount={msg.tokenCount} />
                                            </div>
                                        )}

                                        {/* Show persisted build summary for this message */}
                                        {msg.buildSummary && (
                                            <div className="mt-3">
                                                <BuildSummaryCard summary={msg.buildSummary} />
                                            </div>
                                        )}

                                        {/* Action buttons - show on hover */}
                                        <AssistantMessageActions message={msg} onRevert={onRevert} versions={versions} />
                                    </div>
                                )}
                            </React.Fragment>
                        );
                    })}

                    {/* Live Generation - Plan and steps show during streaming */}
                    {isLoading && ( 
                        <div className="animate-in fade-in slide-in-from-bottom-2 duration-300"> 
                            {/* Aether label - hidden during auto-fix */} 
                            {!isAutoFixing && ( 
                                <div className="flex items-center gap-2 mb-3"> 
                                    <span className="text-base font-semibold tracking-tight text-foreground">Aether</span> 
                                </div> 
                            )} 
 
                            {/* Thinking state - shows before build plan or file steps appear, hidden during auto-fix */} 
                            {!isAutoFixing && !buildPlan && (generationSteps.length === 0 || (generationSteps.length === 1 && generationSteps[0].id === 'init')) && ( 
                                <div className="flex items-center gap-3 mb-4"> 
                                    <div className="w-5 h-5 rounded-full border-2 border-primary border-t-transparent animate-spin" /> 
                                    <span className="text-sm text-muted-foreground animate-pulse">Thinking...</span> 
                                </div> 
                            )} 
 
                            {/* Build plan - shows as soon as streamed */} 
                            {!isAutoFixing && buildPlan && ( 
                                <div className="text-sm text-foreground leading-relaxed mb-4"> 
                                    {buildPlan} 
                                </div> 
                            )} 

                            {/* Live file creation steps - only show when there are actual file steps */}
                            {generationSteps.length > 0 && !(generationSteps.length === 1 && generationSteps[0].id === 'init') && (
                                <div className="mt-3"> 
                                    {/* Header */} 
                                    <div className="flex items-center gap-3 mb-3"> 
                                        <div className="relative flex items-center justify-center w-5 h-5"> 
                                            <div className="absolute w-2.5 h-2.5 bg-primary rounded-full animate-ping opacity-40" /> 
                                            <div className="w-2 h-2 bg-primary rounded-full" /> 
                                        </div> 
                                        <span className="font-mono text-xs uppercase tracking-wider text-primary font-bold"> 
                                            Building Project 
                                        </span> 
                                        <span className="text-muted-foreground text-xs font-mono"> 
                                            {generationSteps.filter(s => s.status === 'completed').length}/{generationSteps.length} files 
                                        </span> 
                                    </div> 
 
                                    {/* Steps List */} 
                                    <div className="space-y-1.5 max-h-[350px] overflow-y-auto custom-scrollbar"> 
                                        {generationSteps.map((step) => ( 
                                            <div key={step.id} className="flex items-center gap-3 py-2 text-xs font-mono"> 
                                                <div className="w-5 h-5 flex items-center justify-center shrink-0"> 
                                                    {step.status === 'completed' ? ( 
                                                        <div className="w-5 h-5 rounded-full bg-emerald-500/20 flex items-center justify-center text-emerald-400"> 
                                                            <Icons.Check size={12} strokeWidth={3} /> 
                                                        </div> 
                                                    ) : step.status === 'in-progress' ? ( 
                                                        <div className="w-5 h-5 rounded-full border-2 border-primary border-t-transparent animate-spin" /> 
                                                    ) : ( 
                                                        <div className="w-5 h-5 rounded-full border border-border bg-card" /> 
                                                    )} 
                                                </div> 
                                                <span className={`flex-1 truncate ${step.status === 'completed' ? 'text-muted-foreground' : step.status === 'in-progress' ? 'text-foreground' : 'text-muted-foreground'}`}> 
                                                    {step.label} 
                                                </span> 
                                                {step.lineCount && step.lineCount > 0 && ( 
                                                    <span className="text-[10px] text-muted-foreground bg-muted px-2 py-0.5 rounded-full"> 
                                                        {step.lineCount} lines 
                                                    </span> 
                                                )} 
                                                {step.status === 'in-progress' && ( 
                                                    <span className="text-[10px] text-primary animate-pulse"> 
                                                        writing... 
                                                    </span> 
                                                )} 
                                            </div> 
                                        ))} 
                                    </div>
                                </div>
                            )}
                        </div>
                    )}
                </div>
            )}

            {/* Generation Error Card */}
            <AnimatePresence>
                {generationError && (
                    <motion.div
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: 20 }}
                        className="sticky bottom-[200px] mx-4 mb-2 z-10"
                    > 
                        <div className="glass-strong glass-border glass-shadow rounded-2xl overflow-hidden"> 
                            <div className="flex items-center justify-between p-3 gap-3"> 
                                <div className="flex items-center gap-2 min-w-0"> 
                                    <div className="shrink-0 w-6 h-6 rounded-md bg-amber-500/15 flex items-center justify-center"> 
                                        <Icons.AlertTriangle size={14} className="text-amber-600 dark:text-amber-300" /> 
                                    </div> 
                                    <span className="text-sm font-medium text-amber-700 dark:text-amber-200 truncate"> 
                                        Generation failed 
                                    </span> 
                                </div> 
 
                                <div className="flex items-center gap-2 shrink-0"> 
                                    {onDismissGenerationError && ( 
                                        <button 
                                            onClick={onDismissGenerationError} 
                                            className="p-2 text-muted-foreground hover:text-foreground hover:bg-muted rounded-full micro" 
                                            title="Dismiss" 
                                        > 
                                            <Icons.X size={14} /> 
                                        </button> 
                                    )} 
                                    {onRetryGeneration && ( 
                                        <button 
                                            onClick={onRetryGeneration} 
                                            className="px-4 py-2 text-sm font-medium text-primary-foreground bg-primary hover:bg-primary/90 rounded-full micro flex items-center gap-1.5 disabled:opacity-60 shadow-sm active:scale-[0.98]" 
                                            disabled={isLoading} 
                                            title="Retry generation" 
                                        > 
                                            <Icons.Refresh size={12} /> 
                                            Retry 
                                        </button> 
                                    )} 
                                </div> 
                            </div> 
 
                            <div className="px-3 pb-3 pt-0"> 
                                <p className="text-[11px] text-amber-700/80 dark:text-amber-200/70 font-mono line-clamp-1"> 
                                    {generationError.length > 120 ? generationError.substring(0, 120) + '...' : generationError} 
                                </p> 
                            </div> 
                        </div> 
                    </motion.div> 
                )} 
            </AnimatePresence> 

            {/* Error Notification Card - Compact with expand */}
            <AnimatePresence>
                {pendingError && (
                    <motion.div
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: 20 }}
                        className="sticky bottom-[140px] mx-4 mb-2 z-10"
                    > 
                        {/* Compact error bar */} 
                        <div className="glass-strong glass-border glass-shadow rounded-2xl overflow-hidden"> 
                            {/* Main row - always visible */} 
                            <div className="flex items-center justify-between p-3 gap-3"> 
                                <div className="flex items-center gap-2 min-w-0"> 
                                    <div className="shrink-0 w-6 h-6 rounded-md bg-red-500/20 flex items-center justify-center"> 
                                        <Icons.AlertTriangle size={14} className="text-red-400" /> 
                                    </div> 
                                    <span className="text-sm font-medium text-red-300 truncate"> 
                                        Runtime Error 
                                    </span> 
                                </div> 
 
                                <div className="flex items-center gap-2 shrink-0"> 
                                    <button 
                                        onClick={onDismissError} 
                                        className="p-2 text-muted-foreground hover:text-foreground hover:bg-muted rounded-full micro" 
                                        title="Dismiss" 
                                    > 
                                        <Icons.X size={14} /> 
                                    </button> 
                                    <button 
                                        onClick={() => onAutoFix && onAutoFix(pendingError)} 
                                        className="px-4 py-2 text-sm font-medium text-primary-foreground bg-primary hover:bg-primary/90 rounded-full micro transition-colors flex items-center gap-1.5 shadow-sm active:scale-[0.98]" 
                                    > 
                                        <Icons.Sparkles size={12} /> 
                                        Auto-fix 
                                    </button> 
                                </div> 
                            </div> 
 
                            {/* Error details - expandable (shown on hover or focus) */} 
                            <div className="px-3 pb-3 pt-0"> 
                                <p className="text-[11px] text-red-400/70 font-mono line-clamp-1"> 
                                    {pendingError.length > 100 ? pendingError.substring(0, 100) + '...' : pendingError} 
                                </p> 
                            </div> 
                        </div> 
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Input Area - Sticky at bottom */}
            <div className="sticky bottom-0 w-full p-4 pb-5 pt-6 mt-auto bg-background border-t border-border">
                {quickPrompts.length > 0 ? (
                    <div className="mb-3 flex flex-wrap gap-2">
                        {quickPrompts.map((prompt) => (
                            <button
                                key={prompt}
                                type="button"
                                onClick={() => handleSend(prompt)}
                                disabled={isLoading}
                                className="h-7 rounded-full border border-border bg-card px-3 text-[11px] text-foreground hover:bg-muted disabled:opacity-50"
                            >
                                {prompt}
                            </button>
                        ))}
                    </div>
                ) : null}
                <ChatInputBox
                    value={input}
                    onChange={setInput}
                    onSend={(value, attachments) => handleSend(value, attachments)}
                    placeholder={inputPlaceholder || PLACEHOLDER_PROMPTS[placeholderIndex]}
                    maxInputChars={MAX_INPUT_CHARS}
                    maxContextChars={MAX_CONTEXT_CHARS}
                    isLoading={isLoading}
                    projects={projects}
                    currentFiles={currentFiles}
                    selectedModel={selectedModel}
                    onSelectModel={(model) => onSelectModel?.(model)}
                    configuredProviders={configuredProviders}
                    onApiKeysClick={onApiKeysClick}
                />
            </div>
        </div>
    );
};
