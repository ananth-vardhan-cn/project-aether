'use client';

import React from 'react';
import { Icons } from '../ui/Icons';
import type { CmsCollection } from '../../hooks/useCmsCollections';
import { IMPORT_PREVIEW_ROW_LIMIT, type CmsImportPreview, type CmsImportPreviewSource } from '../../lib/app-cms-helpers';

type Props = {
    isOpen: boolean;
    cmsCollections: CmsCollection[];
    cmsImportStep: 'form' | 'preview';
    cmsImportPreview: CmsImportPreview | null;
    cmsImportPreviewRows: Array<Record<string, string>>;
    cmsImportPreviewSource: CmsImportPreviewSource | null;
    cmsImportTarget: 'new_collection' | 'existing_collection';
    cmsImportCollectionName: string;
    cmsImportExistingCollectionId: string;
    cmsImportSource: 'google_sheets' | 'notion_document';
    cmsImportLink: string;
    cmsImportData: string;
    cmsImportFirstRowHeader: boolean;
    cmsImportError: string | null;
    canPreviewCmsImport: boolean;
    isCmsImporting: boolean;
    isCmsImportFetching: boolean;
    onClose: () => void;
    onPreview: () => void;
    onConfirm: () => void;
    setCmsImportStep: (step: 'form' | 'preview') => void;
    setCmsImportPreviewSource: (value: CmsImportPreviewSource | null) => void;
    setCmsImportError: (value: string | null) => void;
    setCmsImportSource: (value: 'google_sheets' | 'notion_document') => void;
    setCmsImportLink: (value: string) => void;
    setCmsImportData: (value: string) => void;
    setCmsImportFirstRowHeader: (value: boolean) => void;
    setCmsImportTarget: (value: 'new_collection' | 'existing_collection') => void;
    setCmsImportCollectionName: (value: string) => void;
    setCmsImportExistingCollectionId: (value: string) => void;
};

export function CmsImportModal(props: Props) {
    const {
        isOpen,
        cmsCollections,
        cmsImportStep,
        cmsImportPreview,
        cmsImportPreviewRows,
        cmsImportPreviewSource,
        cmsImportTarget,
        cmsImportCollectionName,
        cmsImportExistingCollectionId,
        cmsImportSource,
        cmsImportLink,
        cmsImportData,
        cmsImportFirstRowHeader,
        cmsImportError,
        canPreviewCmsImport,
        isCmsImporting,
        isCmsImportFetching,
        onClose,
        onPreview,
        onConfirm,
        setCmsImportStep,
        setCmsImportPreviewSource,
        setCmsImportError,
        setCmsImportSource,
        setCmsImportLink,
        setCmsImportData,
        setCmsImportFirstRowHeader,
        setCmsImportTarget,
        setCmsImportCollectionName,
        setCmsImportExistingCollectionId,
    } = props;

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/70 px-3 py-4 backdrop-blur-sm">
            <div className="mx-auto w-full max-w-[760px] rounded-2xl border border-border bg-popover p-4 shadow-2xl">
                <div className="flex items-start justify-between gap-4">
                    <div>
                        <div className="text-xl font-semibold text-foreground">Import CMS Data</div>
                        <div className="mt-0.5 text-xs text-muted-foreground">
                            Import from Google Sheets or a Notion document, then confirm the data before it lands in your CMS.
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={isCmsImportFetching || isCmsImporting}
                        className="h-8 w-8 rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground inline-flex items-center justify-center disabled:opacity-50"
                    >
                        <Icons.X size={16} />
                    </button>
                </div>

                <div className="mt-4 border-t border-border pt-4">
                    {cmsImportStep === 'preview' && cmsImportPreview ? (
                        <>
                            <div className="mb-2 flex items-center justify-between text-xs">
                                <span className="font-medium text-muted-foreground">Preview</span>
                                <div className="flex items-center gap-2 text-muted-foreground">
                                    {cmsImportPreviewSource ? (
                                        <span className="rounded border border-border bg-card px-1.5 py-0.5 text-[10px] uppercase tracking-wide">
                                            Source: {cmsImportPreviewSource === 'link' ? 'Link' : 'Paste'}
                                        </span>
                                    ) : null}
                                    <span>{cmsImportPreview.rowCount} row(s)</span>
                                </div>
                            </div>
                            <div className="mb-2 rounded-lg border border-border bg-card px-2.5 py-2 text-xs text-muted-foreground">
                                Target: {cmsImportTarget === 'new_collection'
                                    ? `New collection (${String(cmsImportCollectionName || '').trim() || 'Untitled'})`
                                    : `Existing collection (${cmsCollections.find((item) => item.id === cmsImportExistingCollectionId)?.name || 'Unknown'})`}
                            </div>
                            <div className="overflow-hidden rounded-lg border border-border bg-card">
                                <div
                                    className="grid border-b border-border bg-muted/40 px-2 py-1.5 text-[11px] font-medium text-foreground"
                                    style={{ gridTemplateColumns: `repeat(${Math.max(1, cmsImportPreview.headers.length)}, minmax(0, 1fr))` }}
                                >
                                    {cmsImportPreview.headers.map((header) => (
                                        <div key={`preview-header-${header.key}`} className="truncate">{header.label}</div>
                                    ))}
                                </div>
                                {cmsImportPreviewRows.map((row, rowIndex) => (
                                    <div
                                        key={`preview-row-${rowIndex}`}
                                        className="grid px-2 py-1.5 text-[11px] text-muted-foreground odd:bg-background/60"
                                        style={{ gridTemplateColumns: `repeat(${Math.max(1, cmsImportPreview.headers.length)}, minmax(0, 1fr))` }}
                                    >
                                        {cmsImportPreview.headers.map((header) => (
                                            <div key={`preview-cell-${rowIndex}-${header.key}`} className="truncate">
                                                {row[header.key] || '-'}
                                            </div>
                                        ))}
                                    </div>
                                ))}
                            </div>
                            {cmsImportPreview.rowCount > IMPORT_PREVIEW_ROW_LIMIT ? (
                                <div className="mt-1 text-[11px] text-muted-foreground">
                                    Showing first {IMPORT_PREVIEW_ROW_LIMIT} rows.
                                </div>
                            ) : null}
                            {cmsImportError ? (
                                <div className="mt-2 text-xs text-red-500">{cmsImportError}</div>
                            ) : null}
                            <div className="mt-4 grid grid-cols-2 gap-2">
                                <button
                                    type="button"
                                    onClick={() => {
                                        setCmsImportStep('form');
                                        setCmsImportPreviewSource(null);
                                        setCmsImportError(null);
                                    }}
                                    disabled={isCmsImporting || isCmsImportFetching}
                                    className="h-10 rounded-lg border border-border text-sm text-foreground hover:bg-muted disabled:opacity-50"
                                >
                                    Back
                                </button>
                                <button
                                    type="button"
                                    onClick={onConfirm}
                                    disabled={isCmsImporting || isCmsImportFetching}
                                    className="h-10 rounded-lg bg-primary text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
                                >
                                    {isCmsImporting ? 'Importing...' : 'Confirm import'}
                                </button>
                            </div>
                        </>
                    ) : (
                        <>
                            <div className="mb-1.5 text-xs font-medium text-muted-foreground">Source</div>
                            <div className="grid grid-cols-2 gap-3">
                                <button
                                    type="button"
                                    onClick={() => setCmsImportSource('google_sheets')}
                                    className={`rounded-xl border px-3 py-2.5 text-left ${
                                        cmsImportSource === 'google_sheets' ? 'border-foreground/60 bg-muted/60' : 'border-border bg-card'
                                    }`}
                                >
                                    <div className="flex items-start gap-2">
                                        <Icons.FileGeneric size={16} className="mt-0.5 text-muted-foreground" />
                                        <div>
                                            <div className="text-sm font-semibold text-foreground">Google Sheets</div>
                                            <div className="text-xs text-muted-foreground">Paste a share link or CSV export.</div>
                                        </div>
                                    </div>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setCmsImportSource('notion_document')}
                                    className={`rounded-xl border px-3 py-2.5 text-left ${
                                        cmsImportSource === 'notion_document' ? 'border-foreground/60 bg-muted/60' : 'border-border bg-card'
                                    }`}
                                >
                                    <div className="flex items-start gap-2">
                                        <Icons.FileText size={16} className="mt-0.5 text-muted-foreground" />
                                        <div>
                                            <div className="text-sm font-semibold text-foreground">Notion Document</div>
                                            <div className="text-xs text-muted-foreground">Paste a table or CSV export.</div>
                                        </div>
                                    </div>
                                </button>
                            </div>

                            <div className="mt-3">
                                <div className="mb-1.5 text-xs font-medium text-muted-foreground">Share link (optional if you paste data)</div>
                                <input
                                    value={cmsImportLink}
                                    onChange={(event) => setCmsImportLink(event.target.value)}
                                    placeholder="https://docs.google.com/spreadsheets/d/..."
                                    className="h-9 w-full rounded-lg border border-border bg-card px-3 text-xs text-foreground outline-none placeholder:text-muted-foreground"
                                />
                            </div>

                            <div className="mt-3">
                                <div className="mb-1.5 text-xs font-medium text-muted-foreground">Paste data (CSV or tab-separated)</div>
                                <textarea
                                    value={cmsImportData}
                                    onChange={(event) => setCmsImportData(event.target.value)}
                                    rows={4}
                                    placeholder="Paste rows from Sheets or a Notion table..."
                                    className="w-full resize-none rounded-lg border border-border bg-card px-3 py-2 text-xs text-foreground outline-none placeholder:text-muted-foreground"
                                />
                                <div className="mt-1.5 text-[11px] text-muted-foreground">Tip: Copy a Notion table and paste here for quick import.</div>
                            </div>

                            <label className="mt-3 inline-flex items-center gap-2 text-xs text-foreground">
                                <input
                                    type="checkbox"
                                    checked={cmsImportFirstRowHeader}
                                    onChange={(event) => setCmsImportFirstRowHeader(event.target.checked)}
                                    className="h-4 w-4 rounded border-border"
                                />
                                <span>First row contains column names</span>
                            </label>

                            <div className="mt-4 border-t border-border pt-4">
                                <div className="mb-1.5 text-xs font-medium text-muted-foreground">Target collection</div>
                                <div className="grid grid-cols-2 gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setCmsImportTarget('new_collection')}
                                        className={`h-9 rounded-lg border text-xs ${
                                            cmsImportTarget === 'new_collection' ? 'border-foreground/60 bg-muted/60 text-foreground' : 'border-border bg-card text-muted-foreground'
                                        }`}
                                    >
                                        New collection
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setCmsImportTarget('existing_collection')}
                                        disabled={cmsCollections.length === 0}
                                        className={`h-9 rounded-lg border text-xs ${
                                            cmsImportTarget === 'existing_collection' ? 'border-foreground/60 bg-muted/60 text-foreground' : 'border-border bg-card text-muted-foreground'
                                        } disabled:opacity-50`}
                                    >
                                        Existing collection
                                    </button>
                                </div>
                            </div>

                            {cmsImportTarget === 'new_collection' ? (
                                <div className="mt-3">
                                    <input
                                        value={cmsImportCollectionName}
                                        onChange={(event) => setCmsImportCollectionName(event.target.value)}
                                        placeholder="Collection name"
                                        className="h-9 w-full rounded-lg border border-border bg-card px-3 text-xs text-foreground outline-none placeholder:text-muted-foreground"
                                    />
                                </div>
                            ) : (
                                <div className="mt-3">
                                    {cmsCollections.length > 0 ? (
                                        <select
                                            value={cmsImportExistingCollectionId}
                                            onChange={(event) => setCmsImportExistingCollectionId(event.target.value)}
                                            className="h-9 w-full rounded-lg border border-border bg-card px-3 text-xs text-foreground outline-none"
                                        >
                                            {cmsCollections.map((collection) => (
                                                <option key={`import-${collection.id}`} value={collection.id}>{collection.name}</option>
                                            ))}
                                        </select>
                                    ) : (
                                        <div className="h-9 w-full rounded-lg border border-border bg-card px-3 text-xs text-muted-foreground flex items-center">
                                            Create a collection first.
                                        </div>
                                    )}
                                </div>
                            )}

                            {cmsImportError ? (
                                <div className="mt-2 text-xs text-red-500">{cmsImportError}</div>
                            ) : null}

                            <div className="mt-4 grid grid-cols-2 gap-2">
                                <button
                                    type="button"
                                    onClick={onClose}
                                    disabled={isCmsImportFetching || isCmsImporting}
                                    className="h-10 rounded-lg border border-border text-sm text-foreground hover:bg-muted disabled:opacity-50"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    onClick={onPreview}
                                    disabled={!canPreviewCmsImport || isCmsImportFetching || isCmsImporting}
                                    className="h-10 rounded-lg bg-primary text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
                                >
                                    {isCmsImportFetching ? 'Fetching...' : 'Preview import'}
                                </button>
                            </div>
                        </>
                    )}
                </div>
            </div>
        </div>
    );
}

