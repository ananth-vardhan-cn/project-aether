'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Icons } from '../ui/Icons';

export type LayerNode = {
    id: string;
    tag: string;
    label: string;
    children?: LayerNode[];
};

type Props = {
    tree: LayerNode | null;
    selectedId: string;
    onSelect: (id: string) => void;
    onClose: () => void;
};

function collectCollapsibleIds(node: LayerNode, out: Set<string>) {
    const key = node.id || '__root__';
    if (node.children && node.children.length > 0) {
        out.add(key);
    }
    for (const child of node.children || []) {
        collectCollapsibleIds(child, out);
    }
}

function filterTree(node: LayerNode, query: string): LayerNode | null {
    const lowered = query.trim().toLowerCase();
    if (!lowered) return node;

    const children = (node.children || [])
        .map((child) => filterTree(child, lowered))
        .filter(Boolean) as LayerNode[];

    const matches = node.label.toLowerCase().includes(lowered);
    if (matches || children.length > 0) {
        return { ...node, children };
    }
    return null;
}

export function LayersPanel({ tree, selectedId, onSelect, onClose }: Props) {
    const [query, setQuery] = useState('');
    const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

    const filtered = useMemo(() => {
        if (!tree) return null;
        return filterTree(tree, query);
    }, [query, tree]);

    const collapseAll = useMemo(() => {
        if (!tree) return () => setCollapsed({});
        const ids = new Set<string>();
        collectCollapsibleIds(tree, ids);
        return () => {
            const next: Record<string, boolean> = {};
            ids.forEach((id) => {
                if (id === '__root__') return;
                next[id] = true;
            });
            setCollapsed(next);
        };
    }, [tree]);

    useEffect(() => {
        if (!tree) {
            setCollapsed({});
            return;
        }
        collapseAll();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [tree]);

    const toggle = (id: string) => {
        setCollapsed((prev) => ({ ...prev, [id]: !prev[id] }));
    };

    const renderNode = (node: LayerNode, depth: number) => {
        const hasChildren = Boolean(node.children && node.children.length > 0);
        const isSearchActive = Boolean(query.trim());
        const key = node.id || '__root__';
        const isCollapsed = !isSearchActive && Boolean(collapsed[key]);
        const isSelected = node.id && node.id === selectedId;
        const tag = (node.tag || node.label || '').toLowerCase();

        const Icon = (() => {
            if (tag === 'body') return Icons.Layout;
            if (tag === 'main') return Icons.LayoutDashboard;
            if (tag === 'section') return Icons.RectangleHorizontal;
            if (tag === 'header') return Icons.PanelTop;
            if (tag === 'footer') return Icons.PanelBottom;
            if (tag === 'nav') return Icons.Navigation;
            if (tag === 'aside') return Icons.PanelRight;
            if (tag === 'article') return Icons.FileText;

            if (tag === 'div') return Icons.Square;
            if (tag === 'span') return Icons.Dot;

            if (tag === 'ul' || tag === 'ol') return Icons.List;
            if (tag === 'li') return Icons.Dot;

            if (tag === 'a') return Icons.Link;
            if (tag === 'button') return Icons.MousePointerClick;
            if (tag === 'img') return Icons.Image;
            if (tag === 'svg') return Icons.Shapes;

            if (tag === 'form') return Icons.ClipboardList;
            if (tag === 'input') return Icons.TextCursorInput;
            if (tag === 'textarea') return Icons.AlignLeft;
            if (tag === 'select') return Icons.ListOrdered;

            if (tag === 'style') return Icons.Paintbrush;
            if (tag === 'script') return Icons.FileCode;
            if (tag === 'meta' || tag === 'title' || tag === 'link') return Icons.FileGeneric;

            if (
                tag === 'h1' ||
                tag === 'h2' ||
                tag === 'h3' ||
                tag === 'h4' ||
                tag === 'h5' ||
                tag === 'h6' ||
                tag === 'p' ||
                tag === 'label'
            ) {
                return Icons.Type;
            }

            return Icons.Box;
        })();

        return (
            <div key={`${node.id}:${node.label}:${depth}`}>
                <button 
                    type='button' 
                    onClick={() => { 
                        if (node.id) onSelect(node.id); 
                    }} 
                    className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl text-left text-sm micro ${ 
                        isSelected 
                            ? 'bg-primary/10 text-primary' 
                            : 'text-foreground hover:bg-muted' 
                    }`} 
                    style={{ paddingLeft: 10 + depth * 12 }} 
                    title={node.label} 
                > 
                    {hasChildren ? ( 
                        <span 
                            className='shrink-0 text-muted-foreground micro hover:text-foreground' 
                            onClick={(e) => { 
                                e.preventDefault(); 
                                e.stopPropagation(); 
                                toggle(key); 
                            }} 
                        > 
                            {isCollapsed ? <Icons.ChevronRight size={14} /> : <Icons.ChevronDown size={14} />} 
                        </span> 
                    ) : ( 
                        <span className='w-[14px] shrink-0' /> 
                    )} 
                    <span className='shrink-0 text-muted-foreground'> 
                        <Icon size={14} /> 
                    </span> 
                    <span className='truncate'>{node.label}</span> 
                </button> 

                {hasChildren && !isCollapsed ? (
                    <div>
                        {node.children!.map((child) => renderNode(child, depth + 1))}
                    </div>
                ) : null}
            </div>
        );
    };

    return ( 
        <div className='absolute left-4 top-4 bottom-4 w-[320px] rounded-2xl glass-strong glass-border glass-shadow overflow-hidden flex flex-col z-20'> 
            <div className='p-3 border-b border-border flex items-center justify-between gap-2'> 
                <div className='text-sm font-semibold text-foreground flex items-center gap-2'> 
                    <span className='px-2 py-1 rounded-full border border-border bg-muted text-muted-foreground'>Layers</span> 
                </div> 
                <div className='flex items-center gap-1'> 
                    <button 
                        type='button' 
                        onClick={collapseAll} 
                        className='px-3 py-1.5 rounded-full text-foreground bg-background border border-border text-sm font-medium micro hover:bg-muted' 
                        title='Collapse all' 
                    > 
                        Collapse all 
                    </button> 
                    <button 
                        type='button' 
                        onClick={onClose} 
                        className='p-2 rounded-full text-muted-foreground micro hover:bg-muted hover:text-foreground' 
                        title='Close' 
                    > 
                        <Icons.X size={14} /> 
                    </button> 
                </div> 
            </div> 
 
            <div className='p-3 border-b border-border'> 
                <div className='relative'> 
                    <Icons.Search size={14} className='absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground' /> 
                    <input 
                        value={query} 
                        onChange={(e) => setQuery(e.target.value)} 
                        placeholder='Search...' 
                        className='w-full pl-9 pr-3 py-2 rounded-xl border border-border bg-background text-foreground text-sm placeholder:text-muted-foreground micro outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50' 
                    /> 
                </div> 
            </div> 
 
            <div className='flex-1 overflow-auto p-2'> 
                {!filtered ? ( 
                    <div className='p-3 text-sm text-muted-foreground'> 
                        {tree ? 'No matches.' : 'Open a project to see layers.'} 
                    </div> 
                ) : ( 
                    renderNode(filtered, 0) 
                )}
            </div>
        </div>
    );
}
