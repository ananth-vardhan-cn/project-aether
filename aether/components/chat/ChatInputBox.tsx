'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AIModel, AIProvider, ChatAttachment, File, Project } from '../../types';
import { ModelSelector } from '../ModelSelector';
import { Icons } from '../ui/Icons';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import { getClientAuthSession } from '../../lib/clientAuthSession';
import { timeToNextPaint } from '../../lib/perf';
import { MentionMenu, MentionPickerModal, type MentionDraftAttachment, type MentionSource } from './MentionPicker';

type Props = {
    value: string;
    onChange: (next: string) => void;
    onSend: (value: string, attachments?: ChatAttachment[]) => void;
    placeholder: string;
    maxInputChars: number;
    maxContextChars?: number;
    disabled?: boolean;
    isLoading?: boolean;
    canSend?: boolean;
    selectedModel?: AIModel;
    onSelectModel?: (model: AIModel) => void;
    configuredProviders?: Record<AIProvider, boolean>;
    onApiKeysClick?: () => void;
    variant?: 'default' | 'hero';
    projects?: Project[];
    currentFiles?: File[];
};

type PendingAttachment = {
    id: string;
    name: string;
    mimeType: string;
    size: number;
    kind: 'image' | 'file';
    status: 'uploading' | 'ready' | 'error';
    url?: string;
    error?: string;
    text?: string;
    ref?: ChatAttachment['ref'];
};

const MAX_UPLOAD_ATTACHMENTS = 2;
const MAX_MENTION_ATTACHMENTS = 5;
const ATTACHMENTS_BUCKET = 'aether-assets';

function formatBytes(bytes: number) {
    if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB'];
    const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
    const value = bytes / Math.pow(1024, idx);
    return `${value.toFixed(value >= 10 || idx === 0 ? 0 : 1)} ${units[idx]}`;
}

function formatCount(value: number, mode: 'round' | 'floor' = 'round') {
    if (!Number.isFinite(value)) return '0';
    if (value < 1000) return `${Math.max(0, Math.round(value))}`;
    const scaled = value / 1000;
    const rounded = mode === 'floor'
        ? Math.floor(scaled * 10) / 10
        : Math.round(scaled * 10) / 10;
    return `${Number.isInteger(rounded) ? rounded.toFixed(0) : rounded.toFixed(1)}k`;
}

function sanitizeFilename(name: string) {
    const base = String(name || 'file').trim() || 'file';
    return base.replace(/[^\w.\-]+/g, '-').replace(/-+/g, '-').slice(0, 120);
}

export function ChatInputBox({
    value,
    onChange,
    onSend,
    placeholder,
    maxInputChars,
    maxContextChars,
    disabled = false,
    isLoading = false,
    canSend = true,
    selectedModel,
    onSelectModel,
    configuredProviders,
    onApiKeysClick,
    variant = 'default',
    projects = [],
    currentFiles = [],
}: Props) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const textareaRef = useRef<HTMLTextAreaElement | null>(null);
    const mentionButtonRef = useRef<HTMLButtonElement | null>(null);
    const fileInputRef = useRef<HTMLInputElement | null>(null);

    const [attachments, setAttachments] = useState<PendingAttachment[]>([]);
    const [attachmentError, setAttachmentError] = useState<string | null>(null);

    const mentionCount = useMemo(() => attachments.filter((a) => Boolean(a.ref)).length, [attachments]);
    const uploadCount = useMemo(() => attachments.filter((a) => !a.ref).length, [attachments]);

    const [mentionMenuOpen, setMentionMenuOpen] = useState(false);
    const [mentionPicker, setMentionPicker] = useState<MentionSource | null>(null);
    const [mentionAnchor, setMentionAnchor] = useState<DOMRect | null>(null);
    const [mentionAnchorEl, setMentionAnchorEl] = useState<HTMLElement | null>(null);

    const autoResize = useCallback(() => {
        const textarea = textareaRef.current;
        if (!textarea) return;
        textarea.style.height = 'auto';
        textarea.style.height = `${Math.min(textarea.scrollHeight, 200)}px`;
    }, []);

    useEffect(() => {
        if (!value) {
            const textarea = textareaRef.current;
            if (textarea) textarea.style.height = 'auto';
            return;
        }
        autoResize();
    }, [autoResize, value]);

    const getContextSize = useCallback((att: PendingAttachment) => {
        if (att.text) return att.text.length;
        if (typeof att.size === 'number' && Number.isFinite(att.size)) return Math.max(0, Math.round(att.size));
        return 0;
    }, []);

    const referenceChars = useMemo(() => {
        return attachments.reduce((sum, a) => sum + getContextSize(a), 0);
    }, [attachments, getContextSize]);

    const contextLimit = typeof maxContextChars === 'number' ? maxContextChars : 0;
    const isContextOverLimit = contextLimit > 0 && referenceChars > contextLimit;
    const isPromptOverLimit = value.length > maxInputChars;
    const hasUploading = attachments.some((a) => a.status === 'uploading');
    const hasAttachmentError = attachments.some((a) => a.status === 'error');
    const overLimitAttachmentId = useMemo(() => {
        if (!contextLimit || referenceChars <= contextLimit) return null;
        let running = 0;
        for (const att of attachments) {
            running += getContextSize(att);
            if (running > contextLimit) return att.id;
        }
        return null;
    }, [attachments, contextLimit, getContextSize, referenceChars]);

    const contextCounterClassName = useMemo(() => {
        if (isContextOverLimit) return 'text-red-400';
        if (contextLimit > 0 && referenceChars > contextLimit * 0.8) return 'text-amber-500';
        return 'text-muted-foreground';
    }, [contextLimit, isContextOverLimit, referenceChars]);

    const sendDisabled = disabled || isLoading || !canSend || !value.trim() || isPromptOverLimit || isContextOverLimit || hasUploading || hasAttachmentError;
    const promptError = isPromptOverLimit
        ? `Prompt exceeds ${formatCount(maxInputChars)} characters.`
        : null;

    const handleSend = () => {
        if (sendDisabled) return;
        const ready = attachments.filter((a) => a.status === 'ready' && a.url).map((a) => ({
            id: a.id,
            name: a.name,
            mimeType: a.mimeType,
            size: a.size,
            url: a.url!,
            kind: a.kind,
            text: a.text,
            ref: a.ref,
        } satisfies ChatAttachment));
        onSend(value, ready.length ? ready : undefined);
        setAttachments([]);
        setAttachmentError(null);
        setMentionMenuOpen(false);
        setMentionPicker(null);
    };

    const handleKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === 'Escape') {
            if (mentionPicker) {
                e.preventDefault();
                setMentionPicker(null);
                return;
            }
            if (mentionMenuOpen) {
                e.preventDefault();
                setMentionMenuOpen(false);
                return;
            }
        }

        if (e.key === '@' && !disabled && !isLoading) {
            e.preventDefault();
            openMentionMenu(containerRef.current);
        }

        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            handleSend();
        }
    };

    const openMentionMenu = useCallback((anchorEl?: HTMLElement | null) => {
        timeToNextPaint('mention_menu_open', { source: 'chat_input' }, 1);
        const element = anchorEl ?? containerRef.current;
        const rect = element?.getBoundingClientRect() || null;
        setMentionAnchorEl(element ?? null);
        setMentionAnchor(rect);
        setMentionMenuOpen(true);
    }, []);

    useEffect(() => {
        if (!mentionMenuOpen) return;
        const update = () => {
            const element = mentionAnchorEl ?? containerRef.current;
            const rect = element?.getBoundingClientRect() || null;
            setMentionAnchor(rect);
        };
        update();
        window.addEventListener('resize', update);
        window.addEventListener('scroll', update, true);
        return () => {
            window.removeEventListener('resize', update);
            window.removeEventListener('scroll', update, true);
        };
    }, [mentionMenuOpen, mentionAnchorEl]);

    const uploadAttachment = useCallback(async (file: globalThis.File) => {
        if (!isSupabaseConfigured) {
            throw new Error('Supabase is not configured.');
        }

        const { userId } = await getClientAuthSession();
        if (!userId) {
            throw new Error('Sign in to upload files.');
        }

        const ext = (() => {
            const idx = file.name.lastIndexOf('.');
            if (idx === -1) return '';
            return file.name.slice(idx).toLowerCase();
        })();

        const objectId = typeof crypto?.randomUUID === 'function'
            ? crypto.randomUUID()
            : `${Date.now()}-${Math.random().toString(16).slice(2)}`;

        const safeName = sanitizeFilename(file.name || `upload${ext}`);
        const objectPath = `chat/users/${userId}/${objectId}-${safeName}`;

        const { error } = await supabase.storage
            .from(ATTACHMENTS_BUCKET)
            .upload(objectPath, file, {
                cacheControl: '3600',
                upsert: false,
                contentType: file.type || undefined,
            });

        if (error) throw error;

        const { data } = supabase.storage.from(ATTACHMENTS_BUCKET).getPublicUrl(objectPath);
        const publicUrl = data?.publicUrl ?? '';
        if (!publicUrl) {
            throw new Error('Unable to get public URL for uploaded file.');
        }

        return publicUrl;
    }, []);

    const handleAddFiles = useCallback(async (files: globalThis.File[]) => {
        if (!files.length) return;
        setAttachmentError(null);

        const remaining = Math.max(0, MAX_UPLOAD_ATTACHMENTS - uploadCount);
        if (remaining <= 0) {
            setAttachmentError(`Only ${MAX_UPLOAD_ATTACHMENTS} uploaded files are allowed.`);
            return;
        }

        const selected = files.slice(0, remaining);
        if (files.length > remaining) {
            setAttachmentError(`Only ${MAX_UPLOAD_ATTACHMENTS} uploaded files are allowed. Added ${remaining}.`);
        }

        const optimistic: PendingAttachment[] = selected.map((file) => {
            const id = typeof crypto?.randomUUID === 'function'
                ? crypto.randomUUID()
                : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
            return {
                id,
                name: file.name || 'file',
                mimeType: file.type || 'application/octet-stream',
                size: file.size || 0,
                kind: (file.type || '').startsWith('image/') ? 'image' : 'file',
                status: 'uploading',
            };
        });

        setAttachments((prev) => [...prev, ...optimistic]);

        for (let i = 0; i < selected.length; i += 1) {
            const file = selected[i];
            const id = optimistic[i].id;
            try {
                const url = await uploadAttachment(file);
                setAttachments((prev) => prev.map((a) => a.id === id ? { ...a, status: 'ready', url } : a));
            } catch (err: unknown) {
                const message = err instanceof Error ? err.message : 'Upload failed.';
                setAttachments((prev) => prev.map((a) => a.id === id ? { ...a, status: 'error', error: message } : a));
            }
        }
    }, [uploadAttachment, uploadCount]);

    const handleInsertMention = useCallback((draft: MentionDraftAttachment) => {
        setAttachmentError(null);

        const remaining = Math.max(0, MAX_MENTION_ATTACHMENTS - mentionCount);
        if (remaining <= 0) {
            setAttachmentError(`Only ${MAX_MENTION_ATTACHMENTS} @ references are allowed.`);
            return;
        }

        const id = typeof crypto?.randomUUID === 'function'
            ? crypto.randomUUID()
            : `${Date.now()}-${Math.random().toString(16).slice(2)}`;

        const draftSize = Number(draft.size);
        const size = Number.isFinite(draftSize) && draftSize > 0 ? draftSize : 0;

        setAttachments((prev) => [...prev, {
            id,
            name: draft.name,
            mimeType: draft.mimeType,
            size,
            kind: draft.kind,
            status: 'ready',
            url: draft.url,
            text: draft.text,
            ref: draft.ref,
        }]);
    }, [mentionCount]);

    const handleRemoveAttachment = useCallback((id: string) => {
        setAttachments((prev) => prev.filter((a) => a.id !== id));
        setAttachmentError(null);
    }, []);

    const textareaClassName = variant === 'hero'
        ? 'build-chat-input__textarea w-full bg-transparent text-foreground placeholder:text-muted-foreground text-base p-3 resize-none focus:outline-none min-h-[80px] max-h-64 font-normal leading-relaxed custom-scrollbar disabled:opacity-60'
        : 'w-full bg-transparent text-foreground placeholder:text-muted-foreground text-base p-3 resize-none focus:outline-none max-h-40 font-medium leading-relaxed disabled:opacity-60';

    const containerClassName = variant === 'hero'
        ? 'build-chat-input relative rounded-2xl border border-border bg-card shadow-sm p-3 micro focus-within:ring-[3px] focus-within:ring-ring/50'
        : 'relative rounded-2xl border border-border bg-transparent p-3 micro focus-within:ring-[3px] focus-within:ring-ring/50';

    return (
        <div ref={containerRef} className={containerClassName}>
            <MentionMenu
                open={mentionMenuOpen}
                anchorRect={mentionAnchor}
                onClose={() => setMentionMenuOpen(false)}
                onSelect={(source) => {
                    setMentionMenuOpen(false);
                    setMentionPicker(source);
                }}
            />

            {mentionPicker ? (
                <MentionPickerModal
                    source={mentionPicker}
                    onBack={() => {
                        setMentionPicker(null);
                        openMentionMenu(mentionButtonRef.current);
                    }}
                    onClose={() => setMentionPicker(null)}
                    onInsert={handleInsertMention}
                    projects={projects}
                    currentFiles={currentFiles}
                />
            ) : null}

            {attachments.length ? (
                <div className='flex flex-wrap items-center gap-2 px-1 pb-2'>
                    {attachments.map((att) => (
                        <div
                            key={att.id}
                            className={`group flex items-center gap-2 rounded-xl border px-2.5 py-2 text-xs ${
                                overLimitAttachmentId === att.id
                                    ? 'border-red-500/60 bg-red-500/10 text-red-300'
                                    : 'border-border bg-muted text-foreground'
                            }`}
                        >
                            <div className='shrink-0'>
                                {att.status === 'uploading' ? (
                                    <Icons.Loader2 size={14} className='animate-spin text-muted-foreground' />
                                ) : att.kind === 'image' ? (
                                    <Icons.Image size={14} className='text-muted-foreground' />
                                ) : (
                                    <Icons.FileGeneric size={14} className='text-muted-foreground' />
                                )}
                            </div>
                            <div className='min-w-0'>
                                <div className='max-w-[200px] truncate font-medium'>{att.name}</div>
                                <div className='text-[10px] text-muted-foreground'>
                                    {formatBytes(att.size)}
                                    {att.status === 'error' ? ` • ${att.error || 'Upload failed'}` : ''}
                                </div>
                            </div>
                            <button
                                type='button'
                                onClick={() => handleRemoveAttachment(att.id)}
                                className='ml-1 inline-flex h-6 w-6 items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted micro'
                                title='Remove'
                            >
                                <Icons.X size={14} />
                            </button>
                        </div>
                    ))}
                </div>
            ) : null}

            {attachmentError ? (
                <div className='px-1 pb-2 text-[11px] text-amber-400'>
                    {attachmentError}
                </div>
            ) : null}

            {promptError ? (
                <div className='px-1 pb-2 text-[11px] text-red-400'>
                    {promptError}
                </div>
            ) : null}

            <textarea
                ref={textareaRef}
                value={value}
                onChange={(e) => {
                    onChange(e.target.value);
                    autoResize();
                }}
                onKeyDown={handleKeyDown}
                disabled={disabled}
                placeholder={placeholder}
                className={textareaClassName}
                maxLength={maxInputChars}
                rows={2}
            />
            <div className={variant === 'hero' ? 'build-chat-input__toolbar flex justify-between items-center mt-2 px-1' : 'flex justify-between items-center mt-2 px-1'}>
                <div className={variant === 'hero' ? 'build-chat-input__toolbar-start flex items-center gap-2' : 'flex items-center gap-2'}>
                    {selectedModel && onSelectModel && configuredProviders ? (
                        <ModelSelector
                            selectedModel={selectedModel}
                            onSelectModel={(model) => onSelectModel(model)}
                            configuredProviders={configuredProviders}
                            disabled={disabled || isLoading}
                            onApiKeysClick={onApiKeysClick}
                            showDetailsPanel={false}
                            triggerClassName={variant === 'hero' ? 'build-chat-input__model-trigger' : undefined}
                            geminiOrbInTrigger={variant === 'hero'}
                        />
                    ) : (
                        <div />
                    )}
                    <button
                        type='button'
                        onClick={() => {
                            openMentionMenu(mentionButtonRef.current);
                        }}
                        ref={mentionButtonRef}
                        disabled={disabled || isLoading}
                        className={`${variant === 'hero' ? 'build-chat-input__icon-btn ' : ''}p-2 rounded-xl micro active:scale-[0.98] text-muted-foreground hover:text-foreground hover:bg-muted disabled:opacity-50 disabled:cursor-not-allowed`}
                        title='Insert'
                    >
                        <Icons.At size={16} />
                    </button>
                    <button
                        type='button'
                        onClick={() => fileInputRef.current?.click()}
                        disabled={disabled || isLoading || uploadCount >= MAX_UPLOAD_ATTACHMENTS}
                        className={`${variant === 'hero' ? 'build-chat-input__icon-btn ' : ''}p-2 rounded-xl micro active:scale-[0.98] text-muted-foreground hover:text-foreground hover:bg-muted disabled:opacity-50 disabled:cursor-not-allowed`}
                        title={uploadCount >= MAX_UPLOAD_ATTACHMENTS ? `Max ${MAX_UPLOAD_ATTACHMENTS} uploads` : 'Attach files'}
                    >
                        <Icons.FileGeneric size={16} />
                    </button>
                    {uploadCount > 0 ? (
                        <span className='text-[10px] font-mono text-muted-foreground'>
                            {uploadCount}/{MAX_UPLOAD_ATTACHMENTS}
                        </span>
                    ) : null}
                    {contextLimit > 0 && referenceChars > 0 ? (
                        <span
                            className={`text-[10px] font-mono ${contextCounterClassName}`}
                            title='Context usage'
                        >
                            {formatCount(referenceChars, 'floor')}/{formatCount(contextLimit)}
                        </span>
                    ) : null}
                    <input
                        ref={fileInputRef}
                        type='file'
                        multiple
                        className='hidden'
                        onChange={(e) => {
                            const list = Array.from(e.target.files || []);
                            e.target.value = '';
                            void handleAddFiles(list);
                        }}
                    />
                </div>
                <div className={variant === 'hero' ? 'build-chat-input__toolbar-end flex items-center gap-2' : 'flex items-center gap-2'}>
                    {variant === 'hero' ? (
                        <span className='build-chat-input__hint text-[10px] font-mono text-muted-foreground'>
                            ↵ to send
                        </span>
                    ) : null}
                    <button
                        type='button'
                        onClick={handleSend}
                        disabled={sendDisabled}
                        className={`${variant === 'hero' ? 'build-chat-input__send ' : ''}
                            p-2 rounded-xl micro active:scale-[0.98]
                            ${sendDisabled
                                ? 'text-muted-foreground bg-muted'
                                : 'bg-primary text-primary-foreground hover:bg-primary/90 shadow-sm'}
                        `}
                        title={!canSend ? 'Select an element first' : undefined}
                    >
                        <Icons.Send size={16} />
                    </button>
                </div>
            </div>
        </div>
    );
}
