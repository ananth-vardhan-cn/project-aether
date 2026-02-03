'use client';

import React from 'react';
import type { User } from '@supabase/supabase-js';
import type { AIModel, AIProvider, File, GenerationStep, Project } from '../../types';
import { getPromptLimits } from '../../lib/sanitize';
import { formatHtml } from '../../lib/formatHtml';
import { ChatInputBox } from '../chat/ChatInputBox';
import { CodeEditor } from '../ui/CodeEditor';
import { Icons } from '../ui/Icons';
import { DropdownSelect } from '@/components/ui/dropdown-select';

const LIMITS = getPromptLimits();
// Design-mode prompt input should match the main chat input cap.
const MAX_CHARS = Math.max(6000, LIMITS.maxInputLength);
const MAX_CONTEXT = LIMITS.maxContextLength;

export type TextLayer = {
    id: string;
    tagName: string;
    text: string;
};

type SelectionPayload = {
    id: string;
    tagName: string;
    text: string;
    hasChildElements: boolean;
    attrs: Record<string, string>;
    textLayers?: TextLayer[];
};

type Props = {
    selected: SelectionPayload | null;
    editable: boolean;
    canUploadImages: boolean;
    isUploadingImage: boolean;
    uploadError: string | null;
    user?: User | null;
    projectId?: string | null;
    currentPageName: string;
    htmlPages: string[];
    onChangePage: (pageName: string) => void;
    onClearSelection: () => void;
    onResetUndo: () => void;
    onResetUploadError: () => void;
    onResetLastIframeHtml: () => void;
    onUpdateSelectedText: (text: string) => void;
    onUpdateSelectedAttr: (name: string, value: string) => void;
    onApplyText: (text: string) => void;
    onApplyAttr: (name: string, value: string) => void;
    onDuplicate: () => void;
    onDelete: () => void;
    onPickImage: () => void;
    imageInputRef: React.RefObject<HTMLInputElement | null>;
    onImageFileChange: (event: React.ChangeEvent<HTMLInputElement>) => void;
    onSelectTextLayer: (id: string) => void;
    elementHtml: string;
    isElementHtmlLoading: boolean;
    onRequestElementHtml: () => void;
    onApplyElementHtml: (html: string) => void;
    onApplyPrompt: (instruction: string) => void;
    selectedModel?: AIModel;
    onSelectModel?: (model: AIModel) => void;
    configuredProviders?: Record<AIProvider, boolean>;
    onApiKeysClick?: () => void;
    isLoading?: boolean;
    generationSteps?: GenerationStep[];
    buildPlan?: string;
    projects?: Project[];
    currentFiles?: File[];
    onDragStart?: (event: React.PointerEvent<HTMLDivElement>) => void;
    showResetPosition?: boolean;
    onResetPosition?: () => void;
    isDragging?: boolean;
};

export function DesignPanel({
    selected,
    editable,
    canUploadImages,
    isUploadingImage,
    uploadError,
    user,
    projectId,
    currentPageName,
    htmlPages,
    onChangePage,
    onClearSelection,
    onResetUndo,
    onResetUploadError,
    onResetLastIframeHtml,
    onUpdateSelectedText,
    onUpdateSelectedAttr,
    onApplyText,
    onApplyAttr,
    onDuplicate,
    onDelete,
    onPickImage,
    imageInputRef,
    onImageFileChange,
    onSelectTextLayer,
    elementHtml,
    isElementHtmlLoading,
    onRequestElementHtml,
    onApplyElementHtml,
    onApplyPrompt,
    selectedModel,
    onSelectModel,
    configuredProviders,
    onApiKeysClick,
    isLoading = false,
    generationSteps = [],
    buildPlan = '',
    projects = [],
    currentFiles = [],
    onDragStart,
    showResetPosition = false,
    onResetPosition,
    isDragging = false,
}: Props) {
    const selectedTag = (selected?.tagName || '').toLowerCase();
    const selectedAttrs = selected?.attrs || {};
    const selectedText = selected?.text ?? '';

    const [panelMode, setPanelMode] = React.useState<'edit' | 'prompt' | 'code'>('edit');
    const [promptDraft, setPromptDraft] = React.useState('');
    const [codeDraft, setCodeDraft] = React.useState('');
    const [codeBaseline, setCodeBaseline] = React.useState('');
    const [isFormattingCode, setIsFormattingCode] = React.useState(false);
    const [panelStatus, setPanelStatus] = React.useState<string>('');
    const panelStatusTimerRef = React.useRef<number | null>(null);
    const hasGenerationUpdates = Boolean(buildPlan.trim() || generationSteps.length);
    const isCodeDirty = React.useMemo(() => codeDraft.trim() !== codeBaseline.trim(), [codeBaseline, codeDraft]);

    const panelWidthClass = panelMode === 'code' ? 'w-[520px]' : 'w-[340px]'; 
    const panelHeightClass =
        panelMode === 'code' ? 'h-[calc(100vh-8rem)]' : 'max-h-[calc(100vh-8rem)]';
 
    const topButton = 
        'px-3 py-1.5 rounded-full border text-sm font-medium micro flex items-center gap-2 ' + 
        'bg-background border-border text-foreground hover:bg-muted'; 
 
    const modeButton = (active: boolean) => 
        `px-2.5 py-1 rounded-full text-xs font-medium micro ${ 
            active 
                ? 'bg-primary/10 text-primary' 
                : 'text-muted-foreground hover:text-foreground hover:bg-muted' 
        }`; 

    React.useEffect(() => {
        setPanelMode('edit');
        setPromptDraft('');
        setCodeDraft('');
        setCodeBaseline('');
        setPanelStatus('');
        if (panelStatusTimerRef.current) window.clearTimeout(panelStatusTimerRef.current);
        panelStatusTimerRef.current = null;
    }, [selected?.id]);

    React.useEffect(() => {
        return () => {
            if (panelStatusTimerRef.current) window.clearTimeout(panelStatusTimerRef.current);
        };
    }, []);

    const bumpPanelStatus = React.useCallback((next: string) => {
        setPanelStatus(next);
        if (panelStatusTimerRef.current) window.clearTimeout(panelStatusTimerRef.current);
        panelStatusTimerRef.current = window.setTimeout(() => setPanelStatus(''), 2200);
    }, []);

    const recentSteps = React.useMemo(() => generationSteps.slice(-4), [generationSteps]);
    const liveUpdatesCard = (panelVariant: 'prompt' | 'code') => {
        const showDirty = panelVariant === 'code' && isCodeDirty;
        if (!hasGenerationUpdates && !showDirty && !panelStatus) return null;

        return (
            <div className="rounded-2xl border border-border bg-card p-3 shadow-sm space-y-2">
                <div className="flex items-center justify-between gap-3">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
                        Live Updates
                    </div>
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                        {isLoading ? <Icons.Loader2 size={14} className="animate-spin" /> : null}
                        {showDirty ? <span className="font-semibold text-foreground">Modified</span> : null}
                        {!isLoading && !showDirty && (buildPlan.trim() || generationSteps.length) ? (
                            <Icons.Check size={14} className="text-foreground" />
                        ) : null}
                    </div>
                </div>

                {panelStatus ? (
                    <div className="text-xs text-foreground">{panelStatus}</div>
                ) : null}

                {isLoading && buildPlan.trim() ? (
                    <div className="text-xs text-muted-foreground line-clamp-3">{buildPlan.trim()}</div>
                ) : null}

                {isLoading && recentSteps.length ? (
                    <div className="space-y-1">
                        {recentSteps.map((step) => {
                            const icon =
                                step.status === 'in-progress' ? (
                                    <Icons.Loader2 size={14} className="animate-spin" />
                                ) : step.status === 'completed' ? (
                                    <Icons.Check size={14} />
                                ) : (
                                    <span className="h-3.5 w-3.5 rounded-full border border-border inline-block" />
                                );
                            return (
                                <div key={step.id} className="flex items-center gap-2 text-xs text-muted-foreground">
                                    <span className="text-foreground">{icon}</span>
                                    <span className="truncate">{step.label}</span>
                                </div>
                            );
                        })}
                    </div>
                ) : isLoading ? (
                    <div className="text-xs text-muted-foreground">Starting…</div>
                ) : null}
            </div>
        );
    };

    React.useEffect(() => {
        if (!selected?.id) return;
        if (panelMode !== 'code' && panelMode !== 'prompt') return;
        if (elementHtml.trim()) return;
        if (isElementHtmlLoading) return;
        onRequestElementHtml();
    }, [elementHtml, isElementHtmlLoading, onRequestElementHtml, panelMode, selected?.id]);

    React.useEffect(() => {
        if (!selected?.id) return;
        if (panelMode !== 'code') return;
        const cleaned = elementHtml.trim();
        if (!cleaned) return;
        let cancelled = false;
        setIsFormattingCode(true);
        (async () => {
            try {
                const formatted = (await formatHtml(cleaned)).trim();
                if (cancelled) return;
                const next = formatted || cleaned;
                setCodeBaseline(next);
                setCodeDraft((prev) => (prev.trim() ? prev : next));
            } finally {
                if (!cancelled) setIsFormattingCode(false);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [elementHtml, panelMode, selected?.id]);

    return ( 
        <div
            className={`${panelWidthClass} ${panelHeightClass} flex shrink-0 flex-col overflow-hidden rounded-2xl border border-border glass-strong glass-border glass-shadow`}
        > 
            <div
                className={`p-3 border-b border-border select-none ${isDragging ? 'cursor-grabbing' : 'cursor-default'}`}
                onPointerDown={onDragStart}
            > 
                <div className='flex items-center justify-between gap-3'> 
                    <div className='text-sm font-semibold text-foreground'>Design</div> 
                    <div className='flex items-center gap-2 shrink-0'>
                        {showResetPosition ? (
                            <button
                                type='button'
                                onClick={onResetPosition}
                                onPointerDown={(event) => event.stopPropagation()}
                                className='h-8 w-8 inline-flex items-center justify-center rounded-full border border-border bg-background text-muted-foreground hover:text-foreground hover:bg-muted micro'
                                title='Move to default'
                            >
                                <Icons.Refresh size={14} className='inline-block' />
                            </button>
                        ) : null}
                        <button
                            type='button'
                            onClick={onClearSelection}
                            onPointerDown={(event) => event.stopPropagation()}
                            className='h-8 w-8 inline-flex items-center justify-center rounded-full border border-border bg-background text-muted-foreground hover:text-foreground hover:bg-muted micro'
                            title='Close'
                        >
                            <Icons.X size={14} className='inline-block' />
                        </button>
                    </div>
                </div> 

                <div className='mt-2 flex items-center justify-between gap-3'>
                    <div className='text-xs text-muted-foreground truncate'>
                        Click an element to edit text, images, and links.
                    </div>
                    {htmlPages.length > 1 ? (
                        <div onPointerDown={(event) => event.stopPropagation()}>
                            <DropdownSelect
                                value={currentPageName}
                                label={currentPageName}
                                onChange={(next) => {
                                    onResetLastIframeHtml();
                                    onChangePage(next);
                                    onClearSelection();
                                    onResetUndo();
                                    onResetUploadError();
                                }}
                                options={htmlPages.map((name) => ({ value: name, label: name }))}
                                triggerClassName="h-8 text-xs px-3 font-mono"
                                contentClassName="min-w-56"
                            />
                        </div>
                    ) : (
                        <div className='text-xs text-muted-foreground font-mono shrink-0'>{currentPageName}</div>
                    )}
                </div>
            </div> 
 
            <div
                className={`p-4 flex-1 min-h-0 ${
                    panelMode === 'code'
                        ? 'flex flex-col gap-4 overflow-hidden'
                        : 'space-y-4 overflow-auto'
                }`}
            > 
                {!selected ? ( 
                    <div className='text-sm text-muted-foreground'>Select something in the preview.</div> 
                ) : ( 
                    <> 
                        <div className='rounded-2xl border border-border bg-card p-3 shadow-sm'> 
                            <div className='flex items-center justify-between gap-3'> 
                                <div className='min-w-0'> 
                                    <div className='text-[11px] text-muted-foreground'>Selected</div> 
                                    <div className='mt-1 text-sm text-foreground font-mono uppercase truncate'> 
                                        {selectedTag || 'element'} 
                                    </div> 
                                </div> 
                                <div className='shrink-0 flex items-center gap-1 rounded-full border border-border bg-muted p-1 shadow-sm'> 
                                    <button 
                                        type='button' 
                                        onClick={() => setPanelMode('edit')} 
                                        className={modeButton(panelMode === 'edit')} 
                                    >
                                        Edit
                                    </button>
                                    <button
                                        type='button'
                                        onClick={() => setPanelMode('prompt')}
                                        className={modeButton(panelMode === 'prompt')}
                                        title='Edit with a prompt (AI)'
                                    >
                                        Prompt
                                    </button>
                                    <button
                                        type='button'
                                        onClick={() => setPanelMode('code')}
                                        className={modeButton(panelMode === 'code')}
                                        title='Edit this element HTML'
                                    >
                                        Code
                                    </button>
                                </div>
                            </div>
                        </div>

                        {panelMode === 'edit' ? (
                            <>
                                {selected.hasChildElements && selected.textLayers && selected.textLayers.length > 0 ? (
                                    <div className='rounded-2xl border border-border bg-card p-3 shadow-sm'> 
                                        <div className='text-xs text-muted-foreground'>Text layers</div> 
                                        <div className='mt-2 space-y-2'> 
                                            {selected.textLayers.map((layer) => ( 
                                                <button 
                                                    key={layer.id || layer.tagName + layer.text} 
                                                    type='button' 
                                                    onClick={() => onSelectTextLayer(layer.id)} 
                                                    className='w-full text-left px-2.5 py-2 rounded-xl border border-border bg-background micro hover:bg-muted' 
                                                    title='Select to edit' 
                                                > 
                                                    <div className='flex items-center justify-between gap-2'> 
                                                        <div className='min-w-0'> 
                                                            <div className='text-[11px] text-muted-foreground font-mono truncate'> 
                                                                {layer.tagName.toLowerCase()} 
                                                            </div> 
                                                            <div className='text-xs text-foreground truncate'> 
                                                                {layer.text} 
                                                            </div> 
                                                        </div> 
                                                        <div className='shrink-0 text-muted-foreground'> 
                                                            <Icons.ChevronRight size={14} /> 
                                                        </div> 
                                                    </div> 
                                                </button> 
                                            ))} 
                                        </div> 
                                        <div className='mt-2 text-[11px] text-muted-foreground'> 
                                            Select a text layer to edit it without changing layout. 
                                        </div> 
                                    </div> 
                                ) : null}

                                <div className='space-y-3'> 
                                    <div> 
                                        <div className='text-xs text-muted-foreground mb-1'>Text</div> 
                                        <textarea 
                                            value={selectedText} 
                                            onChange={(e) => onUpdateSelectedText(e.target.value)} 
                                            disabled={!editable || selected.hasChildElements} 
                                            placeholder={selected.hasChildElements ? 'This element has child elements' : 'Edit text...'} 
                                            className='w-full min-h-20 rounded-xl border border-border bg-background text-foreground text-sm p-2 disabled:opacity-50 micro' 
                                        /> 
                                        <button
                                            onClick={() => onApplyText(selected.text)}
                                            className={`${topButton} mt-2 ${editable && !selected.hasChildElements ? '' : 'opacity-40 pointer-events-none'}`}
                                        >
                                            <Icons.Check size={16} />
                                            Apply text
                                        </button>
                                    </div>

                                    {(selectedTag === 'a' || Boolean(selectedAttrs.href)) && ( 
                                        <div> 
                                            <div className='text-xs text-muted-foreground mb-1'>Link (href)</div> 
                                            <input 
                                                value={selectedAttrs.href || ''} 
                                                onChange={(e) => onUpdateSelectedAttr('href', e.target.value)} 
                                                disabled={!editable} 
                                                placeholder='https://... or /page' 
                                                className='w-full rounded-xl border border-border bg-background text-foreground text-sm p-2 disabled:opacity-50 micro' 
                                            /> 
                                            <button
                                                onClick={() => onApplyAttr('href', selected.attrs.href || '')}
                                                className={`${topButton} mt-2 ${editable ? '' : 'opacity-40 pointer-events-none'}`}
                                            >
                                                <Icons.Check size={16} />
                                                Apply href
                                            </button>
                                        </div>
                                    )}

                                    {(selectedTag === 'img' || Boolean(selectedAttrs.src)) && (
                                        <div>
                                            <div className='text-xs text-muted-foreground mb-1'>Image (src)</div>
                                            <input
                                                value={selectedAttrs.src || ''}
                                                onChange={(e) => onUpdateSelectedAttr('src', e.target.value)}
                                                disabled={!editable}
                                                placeholder='https://...'
                                                className='w-full rounded-xl border border-border bg-background text-foreground text-sm p-2 disabled:opacity-50 micro'
                                            />
                                            <button
                                                onClick={() => onApplyAttr('src', selected.attrs.src || '')}
                                                className={`${topButton} mt-2 ${editable ? '' : 'opacity-40 pointer-events-none'}`}
                                            >
                                                <Icons.Check size={16} />
                                                Apply src
                                            </button>

                                            <div className='mt-3 flex items-center justify-between gap-3'>
                                                <div className='text-xs text-muted-foreground'>Upload image</div>
                                                <button
                                                    type='button'
                                                    onClick={onPickImage}
                                                    className={`${topButton} ${canUploadImages && !isUploadingImage ? '' : 'opacity-40 pointer-events-none'}`}
                                                    title={!user ? 'Sign in to upload images' : (!projectId ? 'Select a project first' : undefined)}
                                                >
                                                    {isUploadingImage ? (
                                                        <>
                                                            <Icons.Loader2 size={16} className='animate-spin' />
                                                            Uploading...
                                                        </>
                                                    ) : (
                                                        <>
                                                            <Icons.Download size={16} />
                                                            Choose file
                                                        </>
                                                    )}
                                                </button>
                                                <input
                                                    ref={imageInputRef}
                                                    type='file'
                                                    accept='image/*'
                                                    className='hidden'
                                                    onChange={onImageFileChange}
                                                />
                                            </div>
                                            {uploadError ? (
                                                <div className='mt-2 text-xs text-red-400'>
                                                    {uploadError}
                                                </div>
                                            ) : null}

                                            <div className='mt-3'> 
                                                <div className='text-xs text-muted-foreground mb-1'>Alt text</div> 
                                                <input 
                                                    value={selectedAttrs.alt || ''} 
                                                    onChange={(e) => onUpdateSelectedAttr('alt', e.target.value)} 
                                                    disabled={!editable} 
                                                    placeholder='Describe the image' 
                                                    className='w-full rounded-xl border border-border bg-background text-foreground text-sm p-2 disabled:opacity-50 micro' 
                                                /> 
                                                <button
                                                    onClick={() => onApplyAttr('alt', selected.attrs.alt || '')}
                                                    className={`${topButton} mt-2 ${editable ? '' : 'opacity-40 pointer-events-none'}`}
                                                >
                                                    <Icons.Check size={16} />
                                                    Apply alt
                                                </button>
                                            </div>
                                        </div>
                                    )}

                                    <div className='pt-2 border-t border-border flex gap-2'> 
                                        <button
                                            onClick={onDuplicate}
                                            className={`${topButton} ${editable ? '' : 'opacity-40 pointer-events-none'}`}
                                            title='Duplicate selected element'
                                        >
                                            <Icons.Copy size={16} />
                                            Duplicate
                                        </button>
                                        <button
                                            onClick={onDelete}
                                            className={`${topButton} ${editable ? '' : 'opacity-40 pointer-events-none'}`}
                                            title='Delete selected element'
                                        >
                                            <Icons.Trash size={16} />
                                            Delete
                                        </button>
                                    </div>
                                </div>
                            </>
                        ) : panelMode === 'code' ? (
                                <div className='flex flex-col gap-3 flex-1 min-h-0'>
                                <div className='flex items-center justify-between'>
                                    <div className='text-xs text-muted-foreground'>Element HTML</div> 
                                    <button
                                        type='button'
                                        onClick={onRequestElementHtml}
                                        className={`${topButton} py-1 px-2 ${isElementHtmlLoading ? 'opacity-60 pointer-events-none' : ''}`}
                                        title='Reload element HTML'
                                    >
                                        {isElementHtmlLoading ? (
                                            <Icons.Loader2 size={14} className='animate-spin' />
                                        ) : (
                                            <Icons.Refresh size={14} />
                                        )}
                                    </button>
                                </div>

                                {isFormattingCode ? ( 
                                    <div className='text-[11px] text-muted-foreground flex items-center gap-2'> 
                                        <Icons.Loader2 size={12} className='animate-spin' /> 
                                        Formatting… 
                                    </div> 
                                ) : null} 
 
                                <div className='flex-1 min-h-0 rounded-2xl border border-border overflow-hidden bg-[#0c1216] shadow-sm'> 
                                    <CodeEditor 
                                        value={codeDraft} 
                                        onChange={(next) => setCodeDraft(next)} 
                                        language='html' 
                                        readOnly={!editable}
                                        showLineNumbers={false}
                                    />
                                </div>

                                <div className='flex items-center justify-between gap-2'>
                                    <button
                                        type='button'
                                        onClick={() => {
                                            setCodeDraft(codeBaseline);
                                            bumpPanelStatus('Reset to current element HTML.');
                                        }}
                                        className={`${topButton} ${codeBaseline ? '' : 'opacity-40 pointer-events-none'}`}
                                        title='Reset to the current element HTML'
                                    >
                                        <Icons.Undo size={16} />
                                        Reset
                                    </button>
                                    <button
                                        type='button'
                                        onClick={() => {
                                            try {
                                                onApplyElementHtml(codeDraft);
                                                bumpPanelStatus('Applied element HTML.');
                                            } catch {
                                                bumpPanelStatus('Failed to apply element HTML.');
                                            }
                                        }}
                                        className={`${topButton} ${editable && codeDraft.trim() ? '' : 'opacity-40 pointer-events-none'}`}
                                        title='Replace selected element with this HTML'
                                    >
                                        <Icons.Check size={16} />
                                        Apply
                                    </button>
                                </div>

                                {liveUpdatesCard('code')}

                                {!editable ? ( 
                                    <div className='text-xs text-muted-foreground'> 
                                        Code editing is disabled for this project/version. 
                                    </div> 
                                ) : null} 
                            </div> 
                        ) : ( 
                            <div className='space-y-3'> 
                                <div className='text-xs text-muted-foreground'> 
                                    Describe what you want to change. This sends a new prompt and regenerates the project. 
                                </div> 
 
                                {!elementHtml.trim() ? ( 
                                    <div className='text-xs text-muted-foreground'> 
                                        {isElementHtmlLoading ? 'Loading element context...' : 'Select an element and open Prompt again to load context.'} 
                                    </div> 
                                ) : null} 

                                <ChatInputBox
                                    value={promptDraft}
                                    onChange={setPromptDraft}
                                    onSend={(value) => {
                                        onApplyPrompt(value);
                                        bumpPanelStatus('Sent prompt to Aether…');
                                        setPromptDraft('');
                                    }}
                                    placeholder='Describe a change...'
                                    maxInputChars={MAX_CHARS}
                                    maxContextChars={MAX_CONTEXT}
                                    disabled={!editable}
                                    isLoading={isLoading}
                                    canSend={Boolean(elementHtml.trim())}
                                    projects={projects}
                                    currentFiles={currentFiles}
                                    selectedModel={selectedModel}
                                    onSelectModel={onSelectModel}
                                    configuredProviders={configuredProviders}
                                    onApiKeysClick={onApiKeysClick}
                                />

                                {liveUpdatesCard('prompt')}

                                <div className='rounded-2xl border border-border bg-card p-3 shadow-sm'> 
                                    <div className='flex items-center justify-between gap-3'> 
                                        <div className='text-xs text-muted-foreground'>Selected element</div> 
                                        <div className='text-[11px] text-muted-foreground font-mono truncate'> 
                                            {currentPageName} 
                                        </div> 
                                    </div> 
                                    <div className='mt-1 text-sm text-foreground font-mono uppercase'> 
                                        {selectedTag || 'element'} 
                                    </div> 
                                    {selectedAttrs.class ? ( 
                                        <div className='mt-2 text-[11px] text-muted-foreground font-mono break-words'> 
                                            {selectedAttrs.class} 
                                        </div> 
                                    ) : null} 
                                    <div className='mt-2 text-[11px] text-muted-foreground'> 
                                        Prompt changes should apply to this selection only. 
                                    </div> 
                                </div> 
                            </div>
                        )}
                    </>
                )}
            </div>
        </div>
    );
}
