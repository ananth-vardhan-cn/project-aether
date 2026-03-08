'use client';

/* eslint-disable @next/next/no-img-element */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icons } from './ui/Icons';
import { TW_COLOR_PALETTE } from '../lib/tailwindPalette';
import type { ActiveBackground, BackgroundPreset, BackgroundScope } from '../lib/backgroundComponents';
import { previewClassNameForSeed } from '@/lib/background-presets';
import { detectPageAssets } from '../lib/detectPageAssets';
import { BackgroundImageModal } from './BackgroundImageModal';
import { DropdownSelect } from '@/components/ui/dropdown-select';

type ToolTab = 'fonts' | 'colors' | 'assets';

export type FontsReport = {
    importedFonts: string[];
    usedFonts: Array<{ family: string; count: number }>;
    styles: Array<{
        key: string;
        family: string;
        sizePx: number;
        weight: number;
        italic?: boolean;
        letterSpacing: string;
        trackingKey?: string;
        count: number;
    }>;
    detectedFonts?: Array<{
        className: string;
        label: string;
        count: number;
        weight?: number;
        italic?: boolean;
        trackingKey?: string;
    }>;
    current?: {
        headings?: { family: string; weight: number; tracking: string } | null;
        body?: { family: string; weight: number; tracking: string } | null;
    };
};

export type ColorsReport = {
    modeGuess?: 'light' | 'dark';
    themeColors?: Array<{ base: string; count: number; representative: string; swatch?: { type: string; value: string } | null }>;
    inlineColorCount?: number;
    nonTokenColorCount?: number;
    found?: Array<{
        type: 'token' | 'gradient';
        className: string;
        recipe?: string;
        count: number;
        kind?: 'text' | 'background' | 'border' | 'gradient';
        isHover?: boolean;
        valueLabel?: string;
        swatch?: { type: 'color' | 'gradient'; value: string } | null;
    }>;
    detected?: Array<{
        className: string;
        count: number;
        kind?: 'text' | 'background' | 'border' | 'gradient';
        isHover?: boolean;
        valueLabel?: string;
        swatch?: { type: 'color' | 'gradient'; value: string } | null;
    }>;
};

type TypographySettings = {
    headings: { family: string; weight: number; tracking: string };
    body: { family: string; weight: number; tracking: string };
};

type SelectionToolsModalProps = {
    activeTool: ToolTab | null;
    onClose: () => void;
    isPinned?: boolean;
    onTogglePinned?: () => void;
    onDragStart?: (event: React.PointerEvent<HTMLDivElement>) => void;
    showResetPosition?: boolean;
    onResetPosition?: () => void;
    isDragging?: boolean;

    fontsReport: FontsReport | null;
    onRefreshFonts: () => void;
    onRemoveUnusedFonts: () => void;
    onApplyTypography: (settings: TypographySettings) => void;
    onApplyDetectedFontStyle: (styleKey: string, update: { weight?: number; tracking?: string; italic?: boolean }) => void;
    onDisableImportedFont: (family: string) => void;
    onSetFontClassFamily: (fromClass: string, toClass: string, customFamily?: string) => void;
    onSetFontClassStyle: (className: string, update: { weight?: number; tracking?: string; italic?: boolean }) => void;
    onHighlightFontClass: (className: string, enabled: boolean) => void;

    colorsReport: ColorsReport | null;
    onRefreshColors: () => void;
    onApplyColorToSelection: (property: 'color' | 'background-color' | 'border-color', value: string) => void;
    onInvertColorMode: () => void;
    onReplaceThemeColor: (fromBase: string, toBase: string) => void;
    onReplaceThemeColorsBulk: (fromBases: string[], toBase: string) => void;
    onApplyThemePreset: (toBase: string) => void;
    onRemoveThemeColor: (base: string) => void;
    onReplaceColorClass: (className: string, toValue: string) => void;
    onReplaceColorClassWithTokens: (fromClass: string, toTokens: string) => void;
    onUpdateGradientRecipe: (fromRecipe: string, toRecipe: string) => void;
    onRemoveColorClass: (className: string) => void;
    onHighlightColor: (payload: { className?: string; themeBase?: string; enabled: boolean }) => void;
    onStandardizeColorsToTailwindPalette: () => void;
    selectionId?: string;

    backgroundPresets: BackgroundPreset[];
    activeBackground: ActiveBackground;
    onApplyBackground: (preset: BackgroundPreset, options?: { scope?: BackgroundScope }) => void;
    onRemoveBackground: () => void;
    pageHtml: string;
    canUploadBackgroundImage: boolean;
    onUploadLibraryImage: (file: File) => Promise<string>;
    onRequestSignIn?: () => void;
};

type AnchorRect = {
    left: number;
    top: number;
    right: number;
    bottom: number;
    width: number;
    height: number;
};

const TRACKING_OPTIONS = [
    { key: 'tighter', label: 'Tighter' },
    { key: 'tight', label: 'Tight' },
    { key: 'default', label: 'Default' },
    { key: 'wide', label: 'Wide' },
    { key: 'wider', label: 'Wider' },
    { key: 'widest', label: 'Widest' },
] as const;

const POPULAR_FONTS = [
    'Inter',
    'Geist',
    'Roboto',
    'Open Sans',
    'Lato',
    'Montserrat',
    'Poppins',
    'Source Sans 3',
    'Raleway',
    'Nunito',
    'Newsreader',
    'DM Sans',
    'Manrope',
    'Work Sans',
    'Rubik',
    'Ubuntu',
    'Oswald',
    'Quicksand',
    'Space Grotesk',
    'Plus Jakarta Sans',
    'Bricolage Grotesque',
    'Playfair Display',
    'Instrument Serif',
    'Merriweather',
    'PT Serif',
    'Geist Mono',
    'Space Mono',
    'Google Sans Flex',
    'Cormorant Garamond',
    'Custom',
] as const;

const WEIGHT_OPTIONS = [
    { value: 300, label: 'Light' },
    { value: 400, label: 'Regular' },
    { value: 500, label: 'Medium' },
    { value: 600, label: 'Semibold' },
    { value: 700, label: 'Bold' },
] as const;

const THEME_PRESETS = [
    { key: 'neutral', label: 'Neutral', base: 'neutral', dots: ['bg-neutral-400', 'bg-neutral-500', 'bg-neutral-600', 'bg-neutral-700', 'bg-neutral-800'] },
    { key: 'gray', label: 'Gray', base: 'gray', dots: ['bg-gray-400', 'bg-gray-500', 'bg-gray-600', 'bg-gray-700', 'bg-gray-800'] },
    { key: 'stone', label: 'Stone', base: 'stone', dots: ['bg-stone-400', 'bg-stone-500', 'bg-stone-600', 'bg-stone-700', 'bg-stone-800'] },
    { key: 'slate', label: 'Slate', base: 'slate', dots: ['bg-slate-400', 'bg-slate-500', 'bg-slate-600', 'bg-slate-700', 'bg-slate-800'] },
    { key: 'indigo', label: 'Indigo', base: 'indigo', dots: ['bg-indigo-400', 'bg-indigo-500', 'bg-indigo-600', 'bg-indigo-700', 'bg-indigo-800'] },
    { key: 'blue', label: 'Blue', base: 'blue', dots: ['bg-blue-400', 'bg-blue-500', 'bg-blue-600', 'bg-blue-700', 'bg-blue-800'] },
    { key: 'orange', label: 'Orange', base: 'orange', dots: ['bg-orange-400', 'bg-orange-500', 'bg-orange-600', 'bg-orange-700', 'bg-orange-800'] },
    { key: 'green', label: 'Green', base: 'green', dots: ['bg-green-400', 'bg-green-500', 'bg-green-600', 'bg-green-700', 'bg-green-800'] },
] as const;

const THEME_BASE_OPTIONS = [
    'neutral',
    'gray',
    'stone',
    'slate',
    'indigo',
    'blue',
    'orange',
    'green',
    'red',
    'purple',
    'yellow',
] as const;

const THEME_BASE_SWATCH_CLASS: Record<(typeof THEME_BASE_OPTIONS)[number], string> = {
    neutral: 'bg-neutral-500',
    gray: 'bg-gray-500',
    stone: 'bg-stone-500',
    slate: 'bg-slate-500',
    indigo: 'bg-indigo-500',
    blue: 'bg-blue-500',
    orange: 'bg-orange-500',
    green: 'bg-green-500',
    red: 'bg-red-500',
    purple: 'bg-purple-500',
    yellow: 'bg-yellow-500',
};

const COLOR_SHADE_OPTIONS = ['50', '100', '200', '300', '400', '500', '600', '700', '800', '900', '950'] as const;
const COLOR_OPACITY_OPTIONS = ['100', '95', '90', '80', '70', '60', '50', '40', '30', '20', '10', '5'] as const;

const COLOR_FAMILIES = [
    'slate',
    'gray',
    'zinc',
    'neutral',
    'stone',
    'red',
    'orange',
    'amber',
    'yellow',
    'lime',
    'green',
    'emerald',
    'teal',
    'cyan',
    'sky',
    'blue',
    'indigo',
    'violet',
    'purple',
    'fuchsia',
    'pink',
    'rose',
] as const;

type PickerValue =
    | { mode: 'palette'; base: string; shade: string; opacity: string }
    | { mode: 'hex'; hex: string; opacity: string }
    | { mode: 'keyword'; keyword: string; opacity: string };

type TokenPickerState = {
    kind: 'token';
    fromClass: string;
    util: string;
    value: PickerValue;
};

type GradientPickerState = {
    kind: 'gradient';
    fromRecipe: string;
    fromClass?: string;
    fromUtil?: string;
    variants: string[];
    radialToken: string;
    direction: string;
    from: PickerValue;
    viaEnabled: boolean;
    via: PickerValue;
    to: PickerValue;
};

type ColorPickerState = TokenPickerState | GradientPickerState;

const normalizeHex = (value: string) => {
    const raw = String(value || '').trim();
    if (!raw) return '';
    const hex = raw.startsWith('#') ? raw.slice(1) : raw;
    if (!/^[0-9a-fA-F]{6}$/.test(hex)) return '';
    return `#${hex.toLowerCase()}`;
};

const hexToRgb = (hex: string) => {
    const normalized = normalizeHex(hex);
    if (!normalized) return null;
    const n = Number.parseInt(normalized.slice(1), 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
};

const clampByte = (n: number) => Math.max(0, Math.min(255, Math.round(n)));

const rgbToHex = (r: number, g: number, b: number) => {
    const rr = clampByte(r).toString(16).padStart(2, '0');
    const gg = clampByte(g).toString(16).padStart(2, '0');
    const bb = clampByte(b).toString(16).padStart(2, '0');
    return `#${rr}${gg}${bb}`;
};

const parseValueString = (raw: string): PickerValue => {
    const value = String(raw || '').trim();
    if (!value) return { mode: 'keyword', keyword: 'transparent', opacity: '100' };

    const [colorPartRaw, opacityRaw] = value.split('/');
    const opacity = opacityRaw && /^\d{1,3}$/.test(opacityRaw) ? opacityRaw : '100';
    const colorPart = String(colorPartRaw || '').trim();

    if (!colorPart) return { mode: 'keyword', keyword: 'transparent', opacity };

    if (colorPart.startsWith('[') && colorPart.endsWith(']')) {
        const inner = colorPart.slice(1, -1).trim();
        const hex = normalizeHex(inner);
        if (hex) return { mode: 'hex', hex, opacity };
        return { mode: 'keyword', keyword: colorPart, opacity };
    }

    const keyword = colorPart.toLowerCase();
    if (['transparent', 'white', 'black', 'current', 'inherit'].includes(keyword)) {
        return { mode: 'keyword', keyword, opacity };
    }

    const pieces = colorPart.split('-').filter(Boolean);
    const last = pieces.length ? pieces[pieces.length - 1] : '';
    if (/^\d{2,3}$/.test(last)) {
        return { mode: 'palette', base: pieces.slice(0, -1).join('-'), shade: last, opacity };
    }

    return { mode: 'keyword', keyword: colorPart, opacity };
};

const valueToTailwindValue = (value: PickerValue) => {
    const opacity = String(value.opacity || '').trim() || '100';
    const suffix = opacity !== '100' ? `/${opacity}` : '';

    if (value.mode === 'palette') {
        const base = String(value.base || '').trim();
        const shade = String(value.shade || '').trim();
        return `${base}${shade ? `-${shade}` : ''}${suffix}`;
    }
    if (value.mode === 'hex') {
        const hex = normalizeHex(value.hex);
        if (!hex) return '';
        return `[#${hex.slice(1)}]${suffix}`;
    }
    const keyword = String(value.keyword || '').trim();
    if (!keyword) return '';
    if (keyword === 'transparent') return 'transparent';
    return `${keyword}${suffix}`;
};

const displayValueLabel = (value: PickerValue) => {
    const tw = valueToTailwindValue(value);
    if (!tw) return '';
    if (tw.startsWith('[#')) return `#${tw.slice(2).split(']')[0]}`;
    return tw;
};

const splitVariants = (className: string) => {
    const input = String(className || '').trim();
    if (!input) return [];

    const parts: string[] = [];
    let depth = 0;
    let current = '';
    for (let i = 0; i < input.length; i += 1) {
        const ch = input[i];
        if (ch === '[') depth += 1;
        if (ch === ']') depth = Math.max(0, depth - 1);
        if (ch === ':' && depth === 0) {
            parts.push(current);
            current = '';
            continue;
        }
        current += ch;
    }
    parts.push(current);
    return parts.filter(Boolean);
};

const joinVariants = (parts: string[]) => (parts || []).filter(Boolean).join(':');

const parseTokenClass = (className: string) => {
    const token = String(className || '').trim();
    if (!token) return null;
    const parts = splitVariants(token);
    const last = parts[parts.length - 1] || '';
    const match = last.match(/^(text|bg|border|ring|ring-offset|divide|outline|decoration|shadow|fill|stroke|placeholder|caret|accent)-(.+)$/);
    if (!match) return null;
    return { util: match[1], rawValue: match[2] };
};

const buildReplacedToken = (fromClass: string, util: string, nextValue: string) => {
    const token = String(fromClass || '').trim();
    if (!token) return '';
    const parts = splitVariants(token);
    const variants = parts.length > 1 ? parts.slice(0, -1) : [];
    const last = `${util}-${nextValue}`;
    return variants.length ? joinVariants([...variants, last]) : last;
};

const GRADIENT_DIRECTIONS = [
    { key: 'bg-gradient-to-t', label: 'To Top' },
    { key: 'bg-gradient-to-tr', label: 'To Top Right' },
    { key: 'bg-gradient-to-r', label: 'To Right' },
    { key: 'bg-gradient-to-br', label: 'To Bottom Right' },
    { key: 'bg-gradient-to-b', label: 'To Bottom' },
    { key: 'bg-gradient-to-bl', label: 'To Bottom Left' },
    { key: 'bg-gradient-to-l', label: 'To Left' },
    { key: 'bg-gradient-to-tl', label: 'To Top Left' },
] as const;

const parseGradientRecipe = (recipe: string): GradientPickerState | null => {
    const raw = String(recipe || '').trim();
    if (!raw) return null;
    const tokens = raw.split(/\s+/).filter(Boolean);
    if (!tokens.length) return null;

    const lastPart = (t: string) => {
        const parts = splitVariants(t);
        return String(parts[parts.length - 1] || '').trim();
    };

    const tokenVariants = (t: string) => {
        const parts = splitVariants(t);
        return parts.length > 1 ? parts.slice(0, -1) : [];
    };

    const isRadial = (t: string) => lastPart(t).startsWith('bg-[radial-gradient');
    const isDir = (t: string) => lastPart(t).startsWith('bg-gradient-to-');

    const directionTokenRaw = tokens.find((t) => isDir(t)) || '';
    const radialTokenRaw = tokens.find((t) => isRadial(t)) || '';
    const fromTokenRaw = tokens.find((t) => lastPart(t).startsWith('from-')) || '';
    const viaTokenRaw = tokens.find((t) => lastPart(t).startsWith('via-')) || '';
    const toTokenRaw = tokens.find((t) => lastPart(t).startsWith('to-')) || '';

    const variants = directionTokenRaw
        ? tokenVariants(directionTokenRaw)
        : radialTokenRaw
            ? tokenVariants(radialTokenRaw)
            : fromTokenRaw
                ? tokenVariants(fromTokenRaw)
                : [];

    const directionToken = lastPart(directionTokenRaw);
    const radialToken = lastPart(radialTokenRaw);
    const fromToken = lastPart(fromTokenRaw);
    const viaToken = lastPart(viaTokenRaw);
    const toToken = lastPart(toTokenRaw);

    const direction = radialToken ? '' : (directionToken || GRADIENT_DIRECTIONS[3].key);
    const fromValue = fromToken ? fromToken.replace(/^from-/, '') : 'orange-500';
    const viaValue = viaToken ? viaToken.replace(/^via-/, '') : 'neutral-900';
    const toValue = toToken ? toToken.replace(/^to-/, '') : 'transparent';

    return {
        kind: 'gradient',
        fromRecipe: raw,
        variants,
        radialToken,
        direction,
        from: parseValueString(fromValue),
        viaEnabled: Boolean(viaToken),
        via: parseValueString(viaValue),
        to: parseValueString(toValue),
    };
};

const buildGradientRecipe = (state: GradientPickerState) => {
    const rawTokens: string[] = [];
    if (state.radialToken) rawTokens.push(state.radialToken);
    else rawTokens.push(state.direction || GRADIENT_DIRECTIONS[3].key);

    const from = valueToTailwindValue(state.from);
    const to = valueToTailwindValue(state.to);
    if (from) rawTokens.push(`from-${from}`);
    if (state.viaEnabled) {
        const via = valueToTailwindValue(state.via);
        if (via) rawTokens.push(`via-${via}`);
    }
    if (to) rawTokens.push(`to-${to}`);

    const variants = Array.isArray(state.variants) ? state.variants.filter(Boolean) : [];
    const tokens = variants.length
        ? rawTokens.map((t) => joinVariants([...variants, t]))
        : rawTokens;

    return tokens.join(' ').trim();
};

function segmentedWrap() {
    return 'inline-flex items-center rounded-lg overflow-hidden border border-border bg-muted';
}

function segmentedButton(active: boolean) {
    return `px-3 py-1.5 text-[11px] font-semibold micro ${
        active ? 'bg-background text-foreground' : 'text-muted-foreground hover:text-foreground hover:bg-muted'
    }`;
}

function chipClass(active: boolean) {
    return `px-3 py-1.5 rounded-lg border text-[11px] font-semibold micro ${
        active
            ? 'bg-muted border-border text-primary'
            : 'bg-muted border-border text-muted-foreground hover:text-foreground hover:bg-muted/80'
    }`;
}

function sectionTitle(text: string) {
    return <div className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">{text}</div>;
}

export function SelectionToolsModal(props: SelectionToolsModalProps) {
    const {
        activeTool,
        onClose,
        isPinned = false,
        onTogglePinned,
        onDragStart,
        showResetPosition = false,
        onResetPosition,
        isDragging = false,
        fontsReport,
        onRefreshFonts,
        onRemoveUnusedFonts,
        onApplyTypography,
        onApplyDetectedFontStyle,
        onDisableImportedFont,
        onSetFontClassFamily,
        onSetFontClassStyle,
        onHighlightFontClass,
        colorsReport,
        onRefreshColors,
        onInvertColorMode,
        onReplaceThemeColor,
        onApplyThemePreset,
        onRemoveThemeColor,
        onReplaceColorClass,
        onReplaceColorClassWithTokens,
        onUpdateGradientRecipe,
        onRemoveColorClass,
        onHighlightColor,
        onStandardizeColorsToTailwindPalette,
        backgroundPresets,
        activeBackground,
        onApplyBackground,
        onRemoveBackground,
        pageHtml,
        canUploadBackgroundImage,
        onUploadLibraryImage,
        onRequestSignIn,
    } = props;

    const [colorMode, setColorMode] = useState<'light' | 'dark'>(colorsReport?.modeGuess === 'dark' ? 'dark' : 'light');
    const [colorModeTouched, setColorModeTouched] = useState(false);
    const [detectedFilter, setDetectedFilter] = useState<'all' | 'color' | 'gradient' | 'text' | 'background' | 'border' | 'hover'>('all');
    const [colorPicker, setColorPicker] = useState<ColorPickerState | null>(null);
    const [colorPickerTab, setColorPickerTab] = useState<'solid' | 'linear'>('solid');
    const [colorPickerPos, setColorPickerPos] = useState<{ x: number; y: number } | null>(null);
    const colorPickerRef = useRef<HTMLDivElement | null>(null);
    const [gradientStopTarget, setGradientStopTarget] = useState<'from' | 'via' | 'to'>('from');

    const [backgroundTab, setBackgroundTab] = useState<'embed' | 'video' | 'image'>('embed');
    const [backgroundScope, setBackgroundScope] = useState<BackgroundScope>('page');
    const [unicornInput, setUnicornInput] = useState('');
    const [videoUrl, setVideoUrl] = useState('');
    const [backgroundError, setBackgroundError] = useState<string | null>(null);
    const [showBackgroundImageModal, setShowBackgroundImageModal] = useState(false);
    const [backgroundImageModalAnchor, setBackgroundImageModalAnchor] = useState<AnchorRect | null>(null);

    useEffect(() => {
        const next = activeBackground?.scope === 'hero' ? 'hero' : 'page';
        setBackgroundScope(next);
    }, [activeBackground?.scope]);

    const applyScopeToActiveBackground = useCallback((scope: BackgroundScope) => {
        if (!activeBackground) return;
        if (activeBackground.kind === 'unicornstudio') {
            const projectId = String(activeBackground.projectId || '').trim();
            if (!projectId) return;
            onApplyBackground({
                id: `active-unicorn-${projectId}`,
                title: 'Background Component',
                kind: 'unicornstudio',
                projectId,
                alphaMask: typeof activeBackground.alphaMask === 'number' ? activeBackground.alphaMask : 80,
                previewClassName: previewClassNameForSeed(projectId),
            }, { scope });
            return;
        }
        if (activeBackground.kind === 'video') {
            const url = String(activeBackground.url || '').trim();
            if (!url) return;
            onApplyBackground({
                id: `active-video-${url.slice(0, 24)}`,
                title: 'Background Video',
                kind: 'video',
                url,
            }, { scope });
            return;
        }
        if (activeBackground.kind === 'image') {
            const url = String(activeBackground.url || '').trim();
            if (!url) return;
            onApplyBackground({
                id: `active-image-${url.slice(0, 24)}`,
                title: 'Background Image',
                kind: 'image',
                url,
                creditName: activeBackground.credit?.name,
                creditUrl: activeBackground.credit?.url,
                creditImageUrl: activeBackground.credit?.imageUrl,
            }, { scope });
        }
    }, [activeBackground, onApplyBackground]);

    const detectedPageAssets = useMemo(() => detectPageAssets(pageHtml), [pageHtml]);

    const fontOptions = useMemo(() => {
        const normalize = (value: string) => value.trim().toLowerCase();
        const dedupe = (values: string[]) => {
            const out: string[] = [];
            const seen = new Set<string>();
            values.forEach((value) => {
                const trimmed = value.trim();
                if (!trimmed) return;
                const key = normalize(trimmed);
                if (seen.has(key)) return;
                seen.add(key);
                out.push(trimmed);
            });
            return out;
        };

        const used = (fontsReport?.usedFonts || [])
            .map((entry) => entry.family)
            .filter((family) => family && family !== 'Unknown');

        const imported = (fontsReport?.importedFonts || []).filter(Boolean);

        const popular = Array.from(POPULAR_FONTS);

        const usedSet = new Set(dedupe(used).map(normalize));
        const importedSet = new Set(dedupe(imported).map(normalize));

        const groups = [
            { label: 'Used in this page', options: dedupe(used) },
            { label: 'Imported', options: dedupe(imported.filter((f) => !usedSet.has(normalize(f)))) },
            {
                label: 'Popular',
                options: dedupe(popular.filter((f) => !usedSet.has(normalize(f)) && !importedSet.has(normalize(f)))),
            },
        ].filter((group) => group.options.length > 0);

        const all = dedupe([...used, ...imported, ...popular]);

        return { groups, all };
    }, [fontsReport?.importedFonts, fontsReport?.usedFonts]);

    const [draft, setDraft] = useState<TypographySettings>({
        headings: { family: 'Inter', weight: 600, tracking: 'tight' },
        body: { family: 'Inter', weight: 400, tracking: 'default' },
    });

    const commitTypography = (next: TypographySettings) => {
        setDraft(next);
        onApplyTypography(next);
    };

    const disableImportedFont = (family: string) => {
        if (typeof window === 'undefined') return;
        const name = String(family || '').trim();
        if (!name) return;
        if (name.toLowerCase() === 'inter') return;

        const used = (fontsReport?.usedFonts || []).find((f) => String(f.family || '').trim().toLowerCase() === name.toLowerCase());
        if (used && (used.count || 0) > 0) {
            const ok = window.confirm(`${name} is used ${used.count} time${used.count === 1 ? '' : 's'} on this page. Removing it will change the look. Continue?`);
            if (!ok) return;
        }
        onDisableImportedFont(name);
    };

    const classFamilyOptions = useMemo(() => {
        const seen = new Set<string>();
        const options: Array<{ value: string; label: string }> = [];

        const add = (value: string, label: string) => {
            const v = String(value || '').trim();
            const l = String(label || '').trim();
            if (!v || !l) return;
            if (seen.has(v)) return;
            seen.add(v);
            options.push({ value: v, label: l });
        };

        add('font-inter', 'Inter');
        add('font-geist', 'Geist');
        add('font-roboto', 'Roboto');
        add('font-montserrat', 'Montserrat');
        add('font-poppins', 'Poppins');
        add('font-playfair', 'Playfair Display');
        add('font-instrument-serif', 'Instrument Serif');
        add('font-merriweather', 'Merriweather');
        add('font-bricolage', 'Bricolage Grotesque');
        add('font-jakarta', 'Plus Jakarta Sans');
        add('font-manrope', 'Manrope');
        add('font-space-grotesk', 'Space Grotesk');
        add('font-work-sans', 'Work Sans');
        add('font-pt-serif', 'PT Serif');
        add('font-geist-mono', 'Geist Mono');
        add('font-space-mono', 'Space Mono');
        add('font-quicksand', 'Quicksand');
        add('font-nunito', 'Nunito');
        add('font-newsreader', 'Newsreader');
        add('font-google-sans-flex', 'Google Sans Flex');
        add('font-oswald', 'Oswald');
        add('font-dm-sans', 'DM Sans');
        add('font-cormorant', 'Cormorant Garamond');
        add('font-open-sans', 'Open Sans');
        add('font-lato', 'Lato');
        add('font-source-sans-3', 'Source Sans 3');
        add('font-raleway', 'Raleway');
        add('font-rubik', 'Rubik');
        add('font-ubuntu', 'Ubuntu');
        add('font-custom', 'Custom…');

        return options;
    }, []);

    const labelForThemeBase = (base: string) => {
        const raw = String(base || '').trim();
        if (!raw) return '';
        return raw.charAt(0).toUpperCase() + raw.slice(1);
    };

    const updateTypography = (
        target: 'headings' | 'body',
        updates: Partial<TypographySettings['headings']>
    ) => {
        commitTypography({
            ...draft,
            [target]: { ...draft[target], ...updates },
        });
    };

    const handleFontChange = (target: 'headings' | 'body', nextValue: string) => {
        if (typeof window === 'undefined') return;
        if (nextValue === 'Custom') {
            const typed = window.prompt('Enter a font family name (Google Font or system font):', '')?.trim() ?? '';
            if (!typed) return;
            commitTypography({ ...draft, [target]: { ...draft[target], family: typed } });
            return;
        }
        commitTypography({ ...draft, [target]: { ...draft[target], family: nextValue } });
    };

    const fontsReportCurrent = fontsReport?.current;
    const fontsReportUsedFonts = fontsReport?.usedFonts;

    const fontPairings = useMemo(() => {
        const normalize = (value: string) => value.trim().toLowerCase();
        const seen = new Set<string>();

        const add = (heading: string, body: string) => {
            const h = heading.trim();
            const b = body.trim();
            if (!h || !b) return;
            const key = `${normalize(h)}::${normalize(b)}`;
            if (seen.has(key)) return;
            seen.add(key);
            return { key, heading: h, body: b };
        };

        const out: Array<{ key: string; heading: string; body: string }> = [];

        const currentHeading = fontsReportCurrent?.headings?.family?.trim() || '';
        const currentBody = fontsReportCurrent?.body?.family?.trim() || '';
        const current = currentHeading && currentBody ? add(currentHeading, currentBody) : null;
        if (current) out.push(current);

        const used = (fontsReportUsedFonts || [])
            .map((entry) => entry.family)
            .filter((name) => name && name !== 'Unknown');
        const top = used.slice(0, 6);
        for (let i = 0; i < top.length; i += 1) {
            for (let j = 0; j < top.length; j += 1) {
                if (i === j) continue;
                const pairing = add(top[i], top[j]);
                if (pairing) out.push(pairing);
                if (out.length >= 10) break;
            }
            if (out.length >= 10) break;
        }

        const curated: Array<[string, string]> = [
            ['Inter', 'Inter'],
            ['Inter', 'DM Sans'],
            ['Inter', 'Manrope'],
            ['Manrope', 'Inter'],
            ['Space Grotesk', 'Inter'],
            ['Plus Jakarta Sans', 'Inter'],
            ['Poppins', 'Inter'],
            ['Montserrat', 'Inter'],
            ['Oswald', 'Inter'],
            ['Playfair Display', 'Inter'],
            ['Merriweather', 'Inter'],
            ['Cormorant Garamond', 'Inter'],
            ['Newsreader', 'Inter'],
            ['Roboto', 'Inter'],
            ['Quicksand', 'Inter'],
            ['Work Sans', 'Inter'],
        ];

        curated.forEach(([h, b]) => {
            const pairing = add(h, b);
            if (pairing) out.push(pairing);
        });

        // Keep the list compact and stable.
        const compact = out.slice(0, 16);

        // Prefer showing pairings that are already present in the inferred choices first.
        const available = new Set((fontOptions.all || []).map((f) => normalize(f)));
        compact.sort((a, b) => {
            const aScore = (available.has(normalize(a.heading)) ? 1 : 0) + (available.has(normalize(a.body)) ? 1 : 0);
            const bScore = (available.has(normalize(b.heading)) ? 1 : 0) + (available.has(normalize(b.body)) ? 1 : 0);
            return bScore - aScore;
        });

        return compact;
    }, [fontOptions.all, fontsReportCurrent?.body?.family, fontsReportCurrent?.headings?.family, fontsReportUsedFonts]);

    useEffect(() => {
        if (!colorModeTouched && colorsReport?.modeGuess) {
            setColorMode(colorsReport.modeGuess);
        }
    }, [colorModeTouched, colorsReport?.modeGuess]);

    useEffect(() => {
        const nextHeadings = fontsReportCurrent?.headings;
        const nextBody = fontsReportCurrent?.body;
        setDraft((prev) => ({
            headings: {
                family: nextHeadings?.family || prev.headings.family,
                weight: nextHeadings?.weight || prev.headings.weight,
                tracking: nextHeadings?.tracking || prev.headings.tracking,
            },
            body: {
                family: nextBody?.family || prev.body.family,
                weight: nextBody?.weight || prev.body.weight,
                tracking: nextBody?.tracking || prev.body.tracking,
            },
        }));
    }, [fontsReportCurrent?.body, fontsReportCurrent?.headings]);

    useEffect(() => {
        if (!activeTool) return;
        if (activeTool === 'fonts') onRefreshFonts();
        if (activeTool === 'colors') onRefreshColors();
    }, [activeTool, onRefreshColors, onRefreshFonts]);

    useEffect(() => {
        if (activeTool !== 'colors') setColorPicker(null);
    }, [activeTool]);

    useEffect(() => {
        if (!colorPicker) {
            setColorPickerPos(null);
        }
    }, [colorPicker]);

    const clampPos = useCallback((x: number, y: number, width: number, height: number) => {
        const padding = 12;
        const maxX = Math.max(padding, window.innerWidth - width - padding);
        const maxY = Math.max(padding, window.innerHeight - height - padding);
        return {
            x: Math.min(Math.max(padding, x), maxX),
            y: Math.min(Math.max(padding, y), maxY),
        };
    }, []);

    const computeColorPickerPos = useCallback((triggerRect: DOMRect, pickerWidth: number, pickerHeight: number) => {
        const offset = 12;
        const preferRight = triggerRect.right + offset;
        const preferLeft = triggerRect.left - pickerWidth - offset;
        const hasRoomRight = preferRight + pickerWidth + 12 <= window.innerWidth;
        const hasRoomLeft = preferLeft >= 12;
        const x = hasRoomRight ? preferRight : hasRoomLeft ? preferLeft : preferRight;
        const y = triggerRect.top;
        return clampPos(x, y, pickerWidth, pickerHeight);
    }, [clampPos]);

    const openColorPickerFromTrigger = useCallback((
        event: React.MouseEvent<HTMLElement>,
        tab: 'solid' | 'linear',
        next: ColorPickerState
    ) => {
        const trigger = event.currentTarget;
        const rect = trigger.getBoundingClientRect();
        const assumedWidth = 420;
        const assumedHeight = 560;
        setColorPickerTab(tab);
        setColorPicker(next);
        setColorPickerPos(computeColorPickerPos(rect, assumedWidth, assumedHeight));
    }, [computeColorPickerPos]);

    useEffect(() => {
        if (!colorPicker) return;
        if (!colorPickerPos) return;
        const panel = colorPickerRef.current;
        if (!panel) return;

        const clampToViewport = () => {
            const rect = panel.getBoundingClientRect();
            const next = clampPos(colorPickerPos.x, colorPickerPos.y, rect.width, rect.height);
            if (next.x !== colorPickerPos.x || next.y !== colorPickerPos.y) {
                setColorPickerPos(next);
            }
        };

        clampToViewport();
        const observer = new ResizeObserver(() => clampToViewport());
        observer.observe(panel);
        window.addEventListener('resize', clampToViewport);
        return () => {
            observer.disconnect();
            window.removeEventListener('resize', clampToViewport);
        };
    }, [clampPos, colorPicker, colorPickerPos]);

    useEffect(() => {
        if (activeTool !== 'assets') return;
        setBackgroundError(null);
    }, [activeTool, backgroundTab]);

    const parseUnicornProjectId = (value: string) => {
        const trimmed = String(value || '').trim();
        if (!trimmed) return '';
        const fromSnippet = /data-us-project=(['"])([^'"]+)\1/i.exec(trimmed)?.[2];
        if (fromSnippet) return fromSnippet.trim();
        // Accept plain project IDs pasted directly (Badger-style).
        if (!/[<>\s]/.test(trimmed)) return trimmed;
        return '';
    };

    const applyCustomUnicorn = async () => {
        const projectId = parseUnicornProjectId(unicornInput);
        if (!projectId) {
            setBackgroundError('Enter a valid Unicorn project id.');
            return;
        }
        setBackgroundError(null);
        onApplyBackground({
            id: `custom-unicorn-${projectId}`,
            title: 'Custom Unicorn',
            kind: 'unicornstudio',
            projectId,
            alphaMask: 80,
            previewClassName: previewClassNameForSeed(projectId),
        }, { scope: backgroundScope });
    };

    const applyCustomVideo = async () => {
        const url = String(videoUrl || '').trim();
        if (!url) {
            setBackgroundError('Enter a valid video URL.');
            return;
        }
        setBackgroundError(null);
        onApplyBackground({
            id: `custom-video-${Date.now()}`,
            title: 'Custom Video',
            kind: 'video',
            url,
        }, { scope: backgroundScope });
    };

    const openBackgroundImageModal = (event?: React.MouseEvent<HTMLElement>) => {
        setBackgroundError(null);
        if (event?.currentTarget) {
            const rect = event.currentTarget.getBoundingClientRect();
            setBackgroundImageModalAnchor({
                left: rect.left,
                top: rect.top,
                right: rect.right,
                bottom: rect.bottom,
                width: rect.width,
                height: rect.height,
            });
        } else {
            setBackgroundImageModalAnchor(null);
        }
        setShowBackgroundImageModal(true);
    };

    if (!activeTool) return null;

    return (
        <>
            <div className="w-[420px] max-h-[calc(100vh-6rem)] rounded-2xl overflow-hidden glass-strong glass-border glass-shadow text-foreground">
            <div
                className={`flex items-center justify-between px-4 py-3 border-b border-border select-none ${isDragging ? 'cursor-grabbing' : 'cursor-default'}`}
                onPointerDown={onDragStart}
            >
                    <div className="flex items-center gap-2 text-sm font-semibold">
                        {activeTool === 'fonts' ? <Icons.Type size={16} /> : null}
                        {activeTool === 'colors' ? <Icons.Paintbrush size={16} /> : null}
                        {activeTool === 'assets' ? <Icons.Image size={16} /> : null}
                        {activeTool === 'fonts' ? 'Selection Fonts' : null}
                        {activeTool === 'colors' ? 'Selection Colors' : null}
                        {activeTool === 'assets' ? 'Selection Assets' : null}
                    </div>
                    <div className="flex items-center gap-2">
                        {onTogglePinned ? (
                            <button
                                type="button"
                                className={`p-2 rounded-lg border border-border micro ${
                                    isPinned
                                        ? 'text-foreground bg-muted'
                                        : 'text-muted-foreground hover:text-foreground hover:bg-muted'
                                }`}
                                onClick={onTogglePinned}
                                title={isPinned ? 'Unstick' : 'Stick'}
                            >
                                <Icons.Pin size={16} className={isPinned ? 'fill-current' : ''} />
                            </button>
                        ) : null}
                        {showResetPosition ? (
                            <button
                                type="button"
                                className="p-2 rounded-lg border border-border text-muted-foreground hover:text-foreground hover:bg-muted micro"
                                onClick={onResetPosition}
                                title="Move to default"
                            >
                                <Icons.Refresh size={16} />
                            </button>
                        ) : null}
                        <button
                            type="button"
                            className="p-2 rounded-lg border border-border text-muted-foreground hover:text-foreground hover:bg-muted micro"
                            onClick={onClose}
                            title="Close"
                        >
                            <Icons.X size={16} />
                        </button>
                    </div>
            </div>

            <div className="p-4 overflow-auto max-h-[calc(100vh-10rem)] space-y-6">
                    {activeTool === 'fonts' ? (
                        <>
                            <div className="flex items-center justify-between gap-3">
                                {sectionTitle('Imported Fonts')}
                                <button
                                    type="button"
                                    onClick={onRemoveUnusedFonts}
                                    className="px-3 py-1.5 rounded-lg border border-border bg-muted text-[11px] font-semibold text-foreground hover:bg-muted/80 micro"
                                >
                                    Remove Unused
                                </button>
                            </div>

                            <div className="flex flex-wrap gap-2">
                                {(fontsReport?.importedFonts?.length ? fontsReport.importedFonts : ['Inter']).map((font) => (
                                    <span
                                        key={font}
                                        className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-border bg-muted text-[11px] font-semibold text-foreground"
                                    >
                                        <span>{font}</span>
                                        {String(font || '').trim().toLowerCase() !== 'inter' ? (
                                            <button
                                                type="button"
                                                onClick={() => disableImportedFont(font)}
                                                className="p-0.5 rounded-full border border-border text-muted-foreground hover:text-foreground hover:bg-muted/80 micro"
                                                title={`Remove ${font}`}
                                            >
                                                <Icons.X size={12} />
                                            </button>
                                        ) : null}
                                    </span>
                                ))}
                            </div>

                            <div className="space-y-3">
                                {sectionTitle('Font Pairings')}
                                <div className="text-[11px] text-muted-foreground">Pick a pairing to apply to the page.</div>
                                <div className="grid grid-cols-2 gap-2">
                                    {fontPairings.map((pairing) => {
                                        const isActive =
                                            pairing.heading === draft.headings.family && pairing.body === draft.body.family;
                                        return (
                                            <button
                                                key={pairing.key}
                                                type="button"
                                                onClick={() => {
                                                    const next: TypographySettings = {
                                                        headings: { ...draft.headings, family: pairing.heading },
                                                        body: { ...draft.body, family: pairing.body },
                                                    };
                                                    commitTypography(next);
                                                }}
                                                className={`rounded-xl border px-3 py-3 text-left transition-colors ${
                                                    isActive
                                                        ? 'border-aether-lime/40 bg-aether-lime/10'
                                                        : 'border-border bg-muted hover:bg-muted/80'
                                                }`}
                                            >
                                                <div className="text-sm font-semibold text-foreground">
                                                    {pairing.heading}
                                                </div>
                                                <div className="mt-1 text-xs text-muted-foreground">{pairing.body}</div>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            <div className="space-y-4">
                                {sectionTitle('Change Fonts')}

                                <div className="rounded-xl border border-border bg-muted p-3 space-y-3">
                                    <div className="flex items-center justify-between gap-3">
                                        <div>
                                            <div className="text-xs font-semibold text-foreground">Headings</div>
                                            <div className="text-[11px] text-muted-foreground">Size &gt; 20px</div>
                                        </div>
                                        <DropdownSelect
                                            value={draft.headings.family}
                                            onChange={(next) => handleFontChange('headings', next)}
                                            label={draft.headings.family}
                                            groups={fontOptions.groups.map((group) => ({
                                                label: group.label,
                                                options: group.options.map((font) => ({ value: font, label: font })),
                                            }))}
                                            triggerClassName="h-8 text-xs px-3"
                                            contentClassName="min-w-64"
                                        />
                                    </div>

                                    <div className="flex flex-wrap gap-2">
                                        {WEIGHT_OPTIONS.map((opt) => (
                                            <button
                                                key={opt.value}
                                                type="button"
                                                className={chipClass(draft.headings.weight === opt.value)}
                                                onClick={() => updateTypography('headings', { weight: opt.value })}
                                            >
                                                {opt.label}
                                            </button>
                                        ))}
                                    </div>

                                    <div className="flex flex-wrap gap-2">
                                        {TRACKING_OPTIONS.map((opt) => (
                                            <button
                                                key={opt.key}
                                                type="button"
                                                className={chipClass(draft.headings.tracking === opt.key)}
                                                onClick={() => updateTypography('headings', { tracking: opt.key })}
                                            >
                                                {opt.label}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                <div className="rounded-xl border border-border bg-muted p-3 space-y-3">
                                    <div className="flex items-center justify-between gap-3">
                                        <div>
                                            <div className="text-xs font-semibold text-foreground">Body Text</div>
                                            <div className="text-[11px] text-muted-foreground">Size &le; 20px</div>
                                        </div>
                                        <DropdownSelect
                                            value={draft.body.family}
                                            onChange={(next) => handleFontChange('body', next)}
                                            label={draft.body.family}
                                            groups={fontOptions.groups.map((group) => ({
                                                label: group.label,
                                                options: group.options.map((font) => ({ value: font, label: font })),
                                            }))}
                                            triggerClassName="h-8 text-xs px-3"
                                            contentClassName="min-w-64"
                                        />
                                    </div>

                                    <div className="flex flex-wrap gap-2">
                                        {WEIGHT_OPTIONS.map((opt) => (
                                            <button
                                                key={opt.value}
                                                type="button"
                                                className={chipClass(draft.body.weight === opt.value)}
                                                onClick={() => updateTypography('body', { weight: opt.value })}
                                            >
                                                {opt.label}
                                            </button>
                                        ))}
                                    </div>

                                    <div className="flex flex-wrap gap-2">
                                        {TRACKING_OPTIONS.map((opt) => (
                                            <button
                                                key={opt.key}
                                                type="button"
                                                className={chipClass(draft.body.tracking === opt.key)}
                                                onClick={() => updateTypography('body', { tracking: opt.key })}
                                            >
                                                {opt.label}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            </div>

                            <div className="space-y-3">
                                {sectionTitle('Detected Font Styles')}
                                <div className="space-y-2">
                                    {(fontsReport?.styles || []).slice(0, 18).map((style) => (
                                        <div key={style.key} className="rounded-xl border border-border bg-muted p-3">
                                            <div className="flex items-start justify-between gap-3">
                                                <div className="min-w-0">
                                                    <div className="text-xs font-semibold text-foreground tabular-nums">
                                                        {style.sizePx}px - {style.weight}
                                                    </div>
                                                    <div className="mt-1 text-[11px] text-muted-foreground truncate">
                                                        {style.family} - Used {style.count} time{style.count === 1 ? '' : 's'}
                                                    </div>
                                                </div>
                                                <div className="text-muted-foreground shrink-0 mt-0.5">
                                                    <Icons.Type size={14} />
                                                </div>
                                            </div>

                                            <div className="mt-3 space-y-2">
                                                <div className="flex items-center gap-3 text-[10px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
                                                    <span className="inline-flex items-center gap-2">
                                                        <Icons.Type size={12} />
                                                        Weight
                                                    </span>
                                                    <span className="inline-flex items-center gap-2">
                                                        <Icons.RectangleHorizontal size={12} />
                                                        Spacing
                                                    </span>
                                                </div>
                                                <div className={segmentedWrap()}>
                                                    {WEIGHT_OPTIONS.map((opt, idx) => (
                                                        <button
                                                            key={opt.value}
                                                            type="button"
                                                            onClick={() => onApplyDetectedFontStyle(style.key, { weight: opt.value })}
                                                            className={`${segmentedButton(style.weight === opt.value)} ${
                                                                idx === 0 ? 'rounded-l-lg' : ''
                                                            } ${idx === WEIGHT_OPTIONS.length - 1 ? 'rounded-r-none' : 'border-r-0'}`}
                                                        >
                                                            {opt.label}
                                                        </button>
                                                    ))}
                                                    <button
                                                        type="button"
                                                        onClick={() => onApplyDetectedFontStyle(style.key, { italic: !Boolean(style.italic) })}
                                                        className={`${segmentedButton(Boolean(style.italic))} rounded-r-lg`}
                                                    >
                                                        Italic
                                                    </button>
                                                </div>

                                                <div className={segmentedWrap()}>
                                                    {TRACKING_OPTIONS.map((opt, idx) => (
                                                        <button
                                                            key={opt.key}
                                                            type="button"
                                                            onClick={() => onApplyDetectedFontStyle(style.key, { tracking: opt.key })}
                                                            className={`${segmentedButton(style.trackingKey === opt.key)} ${
                                                                idx === 0 ? 'rounded-l-lg' : ''
                                                            } ${idx === TRACKING_OPTIONS.length - 1 ? 'rounded-r-lg' : 'border-r-0'}`}
                                                        >
                                                            {opt.label}
                                                        </button>
                                                    ))}
                                                </div>
                                            </div>
                                        </div>
                                    ))}

                                    {!fontsReport?.styles?.length ? (
                                        <div className="rounded-xl border border-border bg-muted p-4 text-xs text-muted-foreground">
                                            No font styles detected yet.
                                        </div>
                                    ) : null}
                                </div>
                            </div>

                            <div className="space-y-3">
                                {sectionTitle('Detected Fonts')}
                                <div className="text-[11px] text-muted-foreground">
                                    Lists font family classes found in your HTML (e.g. <code>font-inter</code>, <code>font-playfair</code>).
                                </div>

                                {(fontsReport?.detectedFonts || []).length === 0 ? (
                                    <div className="rounded-xl border border-border bg-muted p-4 text-xs text-muted-foreground text-center">
                                        No specific font classes detected.
                                    </div>
                                ) : (
                                    <div className="space-y-2">
                                        {(fontsReport?.detectedFonts || []).slice(0, 18).map((entry) => (
                                            <div
                                                key={entry.className}
                                                className="rounded-xl border border-border bg-muted p-3"
                                                onMouseEnter={() => onHighlightFontClass(entry.className, true)}
                                                onMouseLeave={() => onHighlightFontClass(entry.className, false)}
                                            >
                                                <div className="flex items-start justify-between gap-3">
                                                    <div className="min-w-0">
                                                        <div className="text-xs font-semibold text-foreground truncate">{entry.label}</div>
                                                        <div className="mt-1 text-[11px] text-muted-foreground font-mono truncate">{entry.className}</div>
                                                        <div className="mt-1 text-[11px] text-muted-foreground">
                                                            Used {entry.count} time{entry.count === 1 ? '' : 's'}
                                                        </div>
                                                    </div>

                                                    <div className="shrink-0">
                                                        <DropdownSelect
                                                            value={entry.className}
                                                            label={entry.label}
                                                            onChange={(nextClass) => {
                                                                if (nextClass === entry.className) return;
                                                                if (nextClass === 'font-custom') {
                                                                    const typed =
                                                                        window.prompt('Enter a font family name (Google Font or system font):', '')?.trim() ?? '';
                                                                    if (!typed) return;
                                                                    onSetFontClassFamily(entry.className, nextClass, typed);
                                                                    return;
                                                                }
                                                                onSetFontClassFamily(entry.className, nextClass);
                                                            }}
                                                            options={[
                                                                { value: entry.className, label: `${entry.label} (Current)` },
                                                                ...classFamilyOptions
                                                                    .filter((opt) => opt.value !== entry.className)
                                                                    .map((opt) => ({ value: opt.value, label: opt.label })),
                                                            ]}
                                                            triggerClassName="h-8 text-xs px-3 font-mono"
                                                            contentClassName="min-w-64"
                                                        />
                                                    </div>
                                                </div>

                                                <div className="mt-3 space-y-2">
                                                    <div className={segmentedWrap()}>
                                                        {WEIGHT_OPTIONS.map((opt, idx) => (
                                                            <button
                                                                key={opt.value}
                                                                type="button"
                                                                onClick={() => onSetFontClassStyle(entry.className, { weight: opt.value })}
                                                                className={`${segmentedButton(entry.weight === opt.value)} ${
                                                                    idx === 0 ? 'rounded-l-lg' : ''
                                                                } ${idx === WEIGHT_OPTIONS.length - 1 ? 'rounded-r-none' : 'border-r-0'}`}
                                                            >
                                                                {opt.label}
                                                            </button>
                                                        ))}
                                                        <button
                                                            type="button"
                                                            onClick={() => onSetFontClassStyle(entry.className, { italic: !Boolean(entry.italic) })}
                                                            className={`${segmentedButton(Boolean(entry.italic))} rounded-r-lg`}
                                                        >
                                                            Italic
                                                        </button>
                                                    </div>

                                                    <div className={segmentedWrap()}>
                                                        {TRACKING_OPTIONS.map((opt, idx) => (
                                                            <button
                                                                key={opt.key}
                                                                type="button"
                                                                onClick={() => onSetFontClassStyle(entry.className, { tracking: opt.key })}
                                                                className={`${segmentedButton(entry.trackingKey === opt.key)} ${
                                                                    idx === 0 ? 'rounded-l-lg' : ''
                                                                } ${idx === TRACKING_OPTIONS.length - 1 ? 'rounded-r-lg' : 'border-r-0'}`}
                                                            >
                                                                {opt.label}
                                                            </button>
                                                        ))}
                                                    </div>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </>
                    ) : null}

                    {activeTool === 'colors' ? (
                        <>
                            <div className="flex items-center justify-between gap-3">
                                {sectionTitle('Color Mode')}
                                <button
                                    type="button"
                                    onClick={onRefreshColors}
                                    className="px-3 py-1.5 rounded-lg border border-border bg-muted text-[11px] font-semibold text-foreground hover:bg-muted/80 micro"
                                >
                                    Refresh
                                </button>
                            </div>

                            <div className="inline-flex items-center rounded-xl border border-border bg-muted p-1">
                                <button
                                    type="button"
                                    className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
                                        colorMode === 'light' ? 'bg-background text-foreground' : 'text-muted-foreground hover:bg-muted/80 hover:text-foreground'
                                    }`}
                                    onClick={() => {
                                        if (colorMode === 'light') return;
                                        setColorModeTouched(true);
                                        setColorMode('light');
                                        onInvertColorMode();
                                    }}
                                >
                                    Light
                                </button>
                                <button
                                    type="button"
                                    className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
                                        colorMode === 'dark' ? 'bg-background text-foreground' : 'text-muted-foreground hover:bg-muted/80 hover:text-foreground'
                                    }`}
                                    onClick={() => {
                                        if (colorMode === 'dark') return;
                                        setColorModeTouched(true);
                                        setColorMode('dark');
                                        onInvertColorMode();
                                    }}
                                >
                                    Dark
                                </button>
                            </div>

                            {colorsReport?.inlineColorCount || colorsReport?.nonTokenColorCount ? (
                                <div className="rounded-xl border border-border bg-muted px-3 py-2 flex items-center justify-between gap-3">
                                    <div className="min-w-0">
                                        <div className="text-xs font-semibold text-foreground">Non-token colors</div>
                                        <div className="text-[11px] text-muted-foreground">
                                            {(colorsReport.inlineColorCount || 0) + (colorsReport.nonTokenColorCount || 0)} element
                                            {(colorsReport.inlineColorCount || 0) + (colorsReport.nonTokenColorCount || 0) === 1 ? '' : 's'} use inline styles or custom Tailwind colors (theme swaps won’t affect these)
                                        </div>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={onStandardizeColorsToTailwindPalette}
                                        className="px-3 py-1.5 rounded-lg border border-border bg-background text-[11px] font-semibold text-foreground hover:bg-muted/80 micro shrink-0"
                                        title="Convert to closest Tailwind palette tokens"
                                    >
                                        Standardize
                                    </button>
                                </div>
                            ) : null}

                            <div className="space-y-3">
                                {sectionTitle('Theme Colors')}
                                <div className="text-[11px] text-muted-foreground">Quick Presets</div>
                                <div className="grid grid-cols-2 gap-2">
                                    {THEME_PRESETS.map((preset) => (
                                        <button
                                            key={preset.key}
                                            type="button"
                                            className="rounded-xl border border-border bg-muted px-3 py-2 text-left hover:bg-muted/80 micro"
                                            onClick={() => {
                                                onApplyThemePreset(preset.base);
                                            }}
                                        >
                                            <div className="flex items-center gap-1.5">
                                                {preset.dots.map((dot) => (
                                                    <span key={dot} className={`h-2.5 w-2.5 rounded-full ${dot}`} />
                                                ))}
                                            </div>
                                            <div className="mt-2 text-xs font-semibold text-foreground">{preset.label}</div>
                                        </button>
                                    ))}
                                </div>

                                <div className="space-y-2">
                                    {(colorsReport?.themeColors || []).map((entry) => (
                                        <div
                                            key={entry.base}
                                            className="rounded-xl border border-border bg-muted px-3 py-2 flex items-center justify-between gap-3"
                                            onMouseEnter={() => onHighlightColor({ themeBase: entry.base, enabled: true })}
                                            onMouseLeave={() => onHighlightColor({ themeBase: entry.base, enabled: false })}
                                        >
                                            <div className="min-w-0">
                                                <div className="text-sm font-semibold text-foreground">{labelForThemeBase(entry.base)}</div>
                                                <div className="text-[11px] text-muted-foreground">
                                                    Used in {entry.count} element{entry.count === 1 ? '' : 's'}
                                                </div>
                                            </div>

                                            <div className="flex items-center gap-2 shrink-0">
                                                <DropdownSelect
                                                    value={entry.base}
                                                    label={(
                                                        <span className="inline-flex items-center gap-2 min-w-0">
                                                            <span
                                                                className="h-3 w-3 rounded-full border border-border shrink-0"
                                                                style={
                                                                    entry.swatch?.type === 'gradient'
                                                                        ? { backgroundImage: entry.swatch.value }
                                                                        : entry.swatch?.value
                                                                            ? { backgroundColor: entry.swatch.value }
                                                                            : { backgroundColor: 'rgba(255,255,255,0.12)' }
                                                                }
                                                            />
                                                            <span className="truncate">{`${entry.base}-500`}</span>
                                                        </span>
                                                    )}
                                                    onChange={(nextBase) => onReplaceThemeColor(entry.base, nextBase)}
                                                    options={THEME_BASE_OPTIONS.map((base) => ({
                                                        value: base,
                                                        label: (
                                                            <span className="inline-flex items-center gap-2">
                                                                <span className={`h-3 w-3 rounded-full border border-border ${THEME_BASE_SWATCH_CLASS[base]}`} />
                                                                <span>{`${base}-500`}</span>
                                                            </span>
                                                        ),
                                                    }))}
                                                    triggerClassName="h-8 text-xs px-3"
                                                    contentClassName="min-w-48"
                                                />
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        if (typeof window !== 'undefined') {
                                                            const ok = window.confirm(`Remove all \"${entry.base}\" theme color classes from the page?`);
                                                            if (!ok) return;
                                                        }
                                                        onRemoveThemeColor(entry.base);
                                                    }}
                                                    className="p-2 rounded-lg border border-border text-muted-foreground hover:text-foreground hover:bg-muted/80 micro"
                                                    title="Remove"
                                                >
                                                    <Icons.X size={14} />
                                                </button>
                                            </div>
                                        </div>
                                    ))}

                                    {!colorsReport?.themeColors?.length ? (
                                        <div className="rounded-xl border border-border bg-muted p-4 text-xs text-muted-foreground">
                                            No theme colors detected yet.
                                        </div>
                                    ) : null}
                                </div>
                            </div>

                            <div className="space-y-3">
                                {sectionTitle('Found Colors')}
                                <div className="flex flex-wrap gap-2">
                                    {(['all', 'color', 'gradient', 'text', 'background', 'border', 'hover'] as const).map((key) => (
                                        <button
                                            key={key}
                                            type="button"
                                            className={chipClass(detectedFilter === key)}
                                            onClick={() => setDetectedFilter(key)}
                                        >
                                            {key === 'all'
                                                ? 'All'
                                                : key === 'color'
                                                    ? 'Color'
                                                    : key === 'gradient'
                                                        ? 'Gradient'
                                                        : key === 'text'
                                                            ? 'Text'
                                                            : key === 'background'
                                                                ? 'Background'
                                                                : key === 'border'
                                                                    ? 'Border'
                                                                    : 'Hover'}
                                        </button>
                                    ))}
                                </div>

                                {(() => {
                                    const all = (colorsReport?.found || []) as NonNullable<ColorsReport['found']>;
                                    const filtered = all.filter((entry) => {
                                        if (detectedFilter === 'all') return true;
                                        if (detectedFilter === 'gradient') return entry.type === 'gradient';
                                        if (detectedFilter === 'hover') return entry.type === 'token' && Boolean(entry.isHover);
                                        if (detectedFilter === 'text') return entry.type === 'token' && entry.kind === 'text';
                                        if (detectedFilter === 'background') return entry.type === 'token' && entry.kind === 'background';
                                        if (detectedFilter === 'border') return entry.type === 'token' && entry.kind === 'border';
                                        if (detectedFilter === 'color') return entry.type === 'token';
                                        return true;
                                    });

                                    const labelForKind = (kind?: string, hover?: boolean) => {
                                        const base =
                                            kind === 'text'
                                                ? 'Text'
                                                : kind === 'background'
                                                    ? 'Background'
                                                    : kind === 'border'
                                                        ? 'Border'
                                                        : kind === 'gradient'
                                                            ? 'Background'
                                                            : 'Color';
                                        return hover ? `${base} (Hover)` : base;
                                    };

                                    return (
                                        <>
                                            <div className="text-[11px] text-muted-foreground">
                                                Found {filtered.length} colors matching your filter
                                            </div>

                                            <div className="space-y-2">
                                                {filtered.slice(0, 80).map((entry) => {
                                                    const isProbablyGradient =
                                                        entry.type === 'gradient' ||
                                                        entry.kind === 'gradient' ||
                                                        entry.swatch?.type === 'gradient' ||
                                                        /(?:bg-gradient-to-|bg-\[(?:linear|radial)-gradient)/.test(entry.className) ||
                                                        /\b(from|via|to)-/.test(entry.className);

                                                    return (
                                                    <div
                                                        key={entry.className}
                                                        className="rounded-xl border border-border bg-muted p-3 flex items-start justify-between gap-3"
                                                        onMouseEnter={() => {
                                                            if (entry.type !== 'token') return;
                                                            onHighlightColor({ className: entry.className, enabled: true });
                                                        }}
                                                        onMouseLeave={() => {
                                                            if (entry.type !== 'token') return;
                                                            onHighlightColor({ className: entry.className, enabled: false });
                                                        }}
                                                    >
                                                        <div className="min-w-0">
                                                            <div className="text-xs font-semibold text-foreground truncate">
                                                                {entry.className}
                                                            </div>
                                                            <div className="mt-1 text-[11px] text-muted-foreground">
                                                                {labelForKind(entry.kind, entry.isHover)} • Used {entry.count} time{entry.count === 1 ? '' : 's'}
                                                            </div>
                                                        </div>

                                                        <div className="flex items-center gap-2 shrink-0">
                                                            <button
                                                                type="button"
                                                                className="inline-flex items-center gap-2 rounded-xl border border-border bg-background px-3 py-2 text-[11px] font-semibold text-foreground hover:bg-muted/80 micro max-w-[160px]"
                                                                title={isProbablyGradient ? 'Edit gradient' : 'Change color'}
                                                                onClick={(event) => {
                                                                    if (isProbablyGradient) {
                                                                        const parsed = parseGradientRecipe(entry.className);
                                                                        if (!parsed) {
                                                                            setGradientStopTarget('from');
                                                                            openColorPickerFromTrigger(event, 'linear', {
                                                                                kind: 'gradient',
                                                                                fromRecipe: entry.className,
                                                                                variants: [],
                                                                                radialToken: '',
                                                                                direction: GRADIENT_DIRECTIONS[3].key,
                                                                                from: parseValueString('orange-500'),
                                                                                viaEnabled: false,
                                                                                via: parseValueString('neutral-900'),
                                                                                to: parseValueString('transparent'),
                                                                            });
                                                                            return;
                                                                        }
                                                                        setGradientStopTarget('from');
                                                                        openColorPickerFromTrigger(event, 'linear', parsed);
                                                                        return;
                                                                    }

                                                                    const parsed = parseTokenClass(entry.className);
                                                                    if (!parsed) return;
                                                                    openColorPickerFromTrigger(event, 'solid', {
                                                                        kind: 'token',
                                                                        fromClass: entry.className,
                                                                        util: parsed.util,
                                                                        value: parseValueString(parsed.rawValue),
                                                                    });
                                                                }}
                                                            >
                                                                <span
                                                                    className="h-3 w-3 rounded-full border border-border shrink-0"
                                                                    style={
                                                                        entry.swatch?.type === 'gradient'
                                                                            ? { backgroundImage: entry.swatch.value }
                                                                            : entry.swatch?.value
                                                                                ? { backgroundColor: entry.swatch.value }
                                                                                : { backgroundColor: 'rgba(255,255,255,0.12)' }
                                                                    }
                                                                />
                                                                <span className="truncate">
                                                                    {entry.type === 'gradient'
                                                                        ? 'Gradient'
                                                                        : entry.valueLabel
                                                                            ? displayValueLabel(parseValueString(entry.valueLabel))
                                                                            : 'Color'}
                                                                </span>
                                                                <Icons.ChevronDown size={14} className="text-muted-foreground" />
                                                            </button>
                                                            {entry.type === 'token' ? (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => onRemoveColorClass(entry.className)}
                                                                    className="p-2 rounded-lg border border-border text-muted-foreground hover:text-foreground hover:bg-muted/80 micro"
                                                                    title="Remove class"
                                                                >
                                                                    <Icons.X size={14} />
                                                                </button>
                                                            ) : null}
                                                        </div>
                                                    </div>
                                                    );
                                                })}

                                                {!colorsReport ? (
                                                    <div className="rounded-xl border border-border bg-muted p-4 text-xs text-muted-foreground">
                                                        Loading colors...
                                                    </div>
                                                ) : null}
                                            </div>
                                        </>
                                    );
                                })()}
                            </div>
                        </>
                    ) : null}

                    {activeTool === 'assets' ? (
                        <>
                            <div className="flex items-center justify-between gap-3">
                                {sectionTitle('Background')}
                                <button
                                    type="button"
                                    onClick={onRemoveBackground}
                                    className={`px-3 py-1.5 rounded-lg border border-border bg-muted text-[11px] font-semibold micro ${
                                        activeBackground ? 'text-foreground hover:bg-muted/80' : 'text-muted-foreground opacity-50 pointer-events-none'
                                    }`}
                                    title={activeBackground ? 'Remove background' : 'No background to remove'}
                                >
                                    {activeBackground?.kind === 'image'
                                        ? 'Remove Image'
                                        : activeBackground?.kind === 'video'
                                            ? 'Remove Video'
                                            : 'Remove'}
                                </button>
                            </div>

                            <div className="text-[11px] text-muted-foreground">
                                Applies to the preview immediately. Click <span className="font-semibold text-foreground">Save</span> to persist (export/publish).
                            </div>

                            <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-muted/40 p-2">
                                <div className="min-w-0">
                                    <div className="text-xs font-semibold text-foreground">Scope</div>
                                    <div className="text-[10px] text-muted-foreground">
                                        Page stays fixed while scrolling. Hero scrolls away after the first screen.
                                    </div>
                                </div>
                                <div className="inline-flex items-center gap-1 rounded-full border border-border bg-muted p-1 shrink-0">
                                    {(['page', 'hero'] as const).map((key) => {
                                        const active = backgroundScope === key;
                                        return (
                                            <button
                                                key={key}
                                                type="button"
                                                onClick={() => {
                                                    setBackgroundScope(key);
                                                    applyScopeToActiveBackground(key);
                                                }}
                                                className={`rounded-full px-3 py-2 text-xs font-semibold micro ${
                                                    active
                                                        ? 'bg-background text-foreground'
                                                        : 'text-muted-foreground hover:text-foreground hover:bg-muted/80'
                                                }`}
                                            >
                                                {key === 'page' ? 'Page' : 'Hero'}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            <div className="inline-flex items-center gap-1 rounded-full border border-border bg-muted p-1">
                                {(['embed', 'video', 'image'] as const).map((key) => {
                                    const active = backgroundTab === key;
                                    return (
                                        <button
                                            key={key}
                                            type="button"
                                            onClick={() => setBackgroundTab(key)}
                                            className={`rounded-full px-3 py-2 text-xs font-semibold micro ${
                                                active
                                                    ? 'bg-background text-foreground'
                                                    : 'text-muted-foreground hover:text-foreground hover:bg-muted/80'
                                            }`}
                                        >
                                            {key === 'embed' ? 'Embed' : key === 'video' ? 'Video' : 'Image'}
                                        </button>
                                    );
                                })}
                            </div>

                            {backgroundTab === 'embed' ? (
                                <>
                                    <div className="space-y-3">
                                        {sectionTitle('Components')}
                                        <div className="grid grid-cols-2 gap-3">
                                            {backgroundPresets.map((preset) => {
                                                const selected =
                                                    preset.kind === 'unicornstudio'
                                                        ? activeBackground?.kind === 'unicornstudio' &&
                                                          activeBackground.projectId === preset.projectId
                                                        : preset.kind === 'video'
                                                            ? activeBackground?.kind === 'video' &&
                                                              activeBackground.url === preset.url
                                                            : activeBackground?.kind === 'image' &&
                                                              activeBackground.url === preset.url;
                                                return (
                                                    <button
                                                        key={preset.id}
                                                        type="button"
                                                        onClick={() => onApplyBackground(preset, { scope: backgroundScope })}
                                                        className={`rounded-2xl border text-left overflow-hidden micro ${
                                                            selected
                                                                ? 'border-primary/40'
                                                                : 'border-border hover:bg-muted/80'
                                                        }`}
                                                        title={selected ? 'Applied' : 'Apply background'}
                                                    >
                                                        <div className="relative h-24 bg-background">
                                                            {preset.thumbnailUrl ? (
                                                                <img
                                                                    src={preset.thumbnailUrl}
                                                                    alt={`${preset.title} thumbnail`}
                                                                    loading="lazy"
                                                                    className="absolute inset-0 h-full w-full object-contain bg-black"
                                                                />
                                                            ) : (
                                                                <div className={`absolute inset-0 ${preset.previewClassName || 'bg-muted'}`} />
                                                            )}
                                                            <div className="absolute inset-0 bg-gradient-to-t from-black/55 to-transparent pointer-events-none" />
                                                            {preset.pro ? (
                                                                <span className="absolute top-2 right-2 rounded-full border border-white/15 bg-black/50 px-2 py-0.5 text-[10px] font-semibold text-white">
                                                                    PRO
                                                                </span>
                                                            ) : null}
                                                            {selected ? (
                                                                <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full border border-white/15 bg-black/45 px-2 py-0.5 text-[10px] font-semibold text-white">
                                                                    <Icons.Check size={12} />
                                                                    Applied
                                                                </span>
                                                            ) : null}
                                                        </div>
                                                        <div className="p-3">
                                                            <div className="text-xs font-semibold text-foreground truncate">
                                                                {preset.title}
                                                            </div>
                                                            <div className="mt-0.5 text-[11px] text-muted-foreground">
                                                                {preset.kind === 'unicornstudio'
                                                                    ? 'UnicornStudio'
                                                                    : preset.kind === 'video'
                                                                        ? 'Uploaded Video'
                                                                        : 'Background'}
                                                            </div>
                                                        </div>
                                                    </button>
                                                );
                                            })}
                                        </div>

                                        {!backgroundPresets.length ? (
                                            <div className="rounded-xl border border-border bg-muted p-4 text-xs text-muted-foreground">
                                                No background presets configured yet.
                                            </div>
                                        ) : null}
                                    </div>

                                    <div className="space-y-3">
                                        {sectionTitle('Custom URL')}
                                        <div className="flex items-center gap-2">
                                            <button
                                                type="button"
                                                disabled
                                                className="rounded-full border border-border bg-muted px-3 py-1.5 text-xs font-semibold text-muted-foreground opacity-60"
                                                title="Spline support coming soon"
                                            >
                                                Spline
                                            </button>
                                            <button
                                                type="button"
                                                className="rounded-full border border-border bg-background px-3 py-1.5 text-xs font-semibold text-foreground"
                                            >
                                                Unicorn
                                            </button>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <input
                                                value={unicornInput}
                                                onChange={(e) => setUnicornInput(e.target.value)}
                                                placeholder="Unicorn project id"
                                                className="flex-1 rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none micro"
                                            />
                                            <button
                                                type="button"
                                                onClick={applyCustomUnicorn}
                                                className="h-10 w-10 inline-flex items-center justify-center rounded-xl border border-border bg-background text-foreground hover:bg-muted/80 micro"
                                                title="Apply"
                                            >
                                                <Icons.Check size={16} />
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setUnicornInput('')}
                                                className="h-10 w-10 inline-flex items-center justify-center rounded-xl border border-border bg-muted text-muted-foreground hover:text-foreground hover:bg-muted/80 micro"
                                                title="Clear"
                                            >
                                                <Icons.X size={16} />
                                            </button>
                                        </div>
                                        <div className="text-[10px] text-muted-foreground">
                                            Animated backgrounds will only appear when Preview is active.
                                        </div>
                                    </div>
                                </>
                            ) : null}

                            {backgroundTab === 'video' ? (
                                <div className="space-y-3">
                                    {sectionTitle('Video URL')}
                                    <div className="flex items-center gap-2">
                                        <input
                                            value={videoUrl}
                                            onChange={(e) => setVideoUrl(e.target.value)}
                                            placeholder="https://example.com/video.mp4"
                                            className="flex-1 rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none micro"
                                        />
                                        <button
                                            type="button"
                                            onClick={applyCustomVideo}
                                            className="h-10 w-10 inline-flex items-center justify-center rounded-xl border border-border bg-background text-foreground hover:bg-muted/80 micro"
                                            title="Apply"
                                        >
                                            <Icons.Check size={16} />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setVideoUrl('')}
                                            className="h-10 w-10 inline-flex items-center justify-center rounded-xl border border-border bg-muted text-muted-foreground hover:text-foreground hover:bg-muted/80 micro"
                                            title="Clear"
                                        >
                                            <Icons.X size={16} />
                                        </button>
                                    </div>
                                    <div className="text-[10px] text-muted-foreground">
                                        Supports MP4, WebM, OGG, and MOV. Video will autoplay and loop.
                                    </div>
                                </div>
                            ) : null}

                            {backgroundTab === 'image' ? (
                                <div className="space-y-3">
                                    {sectionTitle('Image')}

                                    {activeBackground?.kind === 'image' ? (
                                        <div className="group relative overflow-hidden rounded-2xl border border-border bg-card">
                                            <img
                                                src={activeBackground.url}
                                                alt="Background preview"
                                                className="h-24 w-full object-cover"
                                                loading="lazy"
                                            />
                                            {activeBackground.credit?.name ? (
                                                <div className="absolute inset-0 flex items-end justify-between gap-2 bg-gradient-to-t from-black/75 via-black/10 to-transparent p-3 opacity-0 transition-opacity group-hover:opacity-100">
                                                    <div className="min-w-0 text-[10px] text-white/85 truncate">
                                                        Photo by{' '}
                                                        <a
                                                            href={activeBackground.credit.imageUrl || activeBackground.credit.url || '#'}
                                                            target="_blank"
                                                            rel="noreferrer"
                                                            className="font-semibold text-white hover:underline"
                                                        >
                                                            {activeBackground.credit.name}
                                                        </a>
                                                    </div>
                                                </div>
                                            ) : null}
                                        </div>
                                    ) : null}

                                    <div className="flex items-center gap-2">
                                        <button
                                            type="button"
                                            onClick={(e) => openBackgroundImageModal(e)}
                                            className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl border border-border bg-background px-3 py-2 text-sm font-medium text-foreground hover:bg-muted/80 micro"
                                        >
                                            <Icons.Image size={16} />
                                            Choose / Upload
                                        </button>
                                    </div>
                                    <div className="text-[10px] text-muted-foreground">
                                        Set an image as a floating page background using fixed positioning.
                                    </div>
                                </div>
                            ) : null}

                            {backgroundError ? (
                                <div className="rounded-xl border border-red-500/25 bg-red-500/10 p-3 text-xs text-red-200">
                                    {backgroundError}
                                </div>
                            ) : null}

                            <BackgroundImageModal
                                isOpen={showBackgroundImageModal}
                                anchorRect={backgroundImageModalAnchor}
                                onClose={() => {
                                    setShowBackgroundImageModal(false);
                                    setBackgroundImageModalAnchor(null);
                                }}
                                canUpload={canUploadBackgroundImage}
                                onRequestSignIn={onRequestSignIn}
                                onUploadFile={onUploadLibraryImage}
                                onSelectImage={({ url, credit }) => {
                                    const normalizedUrl = String(url || '').trim();
                                    if (!normalizedUrl) return;
                                    onApplyBackground({
                                        id: `custom-image-${Date.now()}`,
                                        title: 'Background Image',
                                        kind: 'image',
                                        url: normalizedUrl,
                                        creditName: credit?.name,
                                        creditUrl: credit?.url,
                                        creditImageUrl: credit?.imageUrl,
                                    }, { scope: backgroundScope });
                                }}
                            />

                            {detectedPageAssets.embeds.length || detectedPageAssets.videos.length || detectedPageAssets.images.length ? (
                                <div className="mt-2 pt-4 border-t border-border space-y-3">
                                    {sectionTitle('Detected in page')}

                                    {detectedPageAssets.embeds.length ? (
                                        <div className="space-y-2">
                                            <div className="text-[10px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">Embeds</div>
                                            <div className="space-y-2">
                                                {detectedPageAssets.embeds.slice(0, 8).map((entry) => (
                                                    <div key={`${entry.src}-${entry.count}`} className="rounded-xl border border-border bg-muted px-3 py-2 text-xs text-foreground">
                                                        <div className="flex items-center justify-between gap-2">
                                                            <div className="min-w-0 truncate">
                                                                {entry.src.startsWith('unicorn:') ? (
                                                                    <span className="font-mono">{entry.src.replace('unicorn:', '')}</span>
                                                                ) : (
                                                                    <span className="font-mono">{entry.src}</span>
                                                                )}
                                                            </div>
                                                            <span className="shrink-0 text-[10px] font-semibold text-muted-foreground">
                                                                {entry.count}×
                                                            </span>
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    ) : null}

                                    {detectedPageAssets.videos.length ? (
                                        <div className="space-y-2">
                                            <div className="text-[10px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">Videos</div>
                                            <div className="space-y-2">
                                                {detectedPageAssets.videos.slice(0, 6).map((entry) => (
                                                    <div key={`${entry.src}-${entry.count}`} className="rounded-xl border border-border bg-muted px-3 py-2 text-xs text-foreground">
                                                        <div className="flex items-center justify-between gap-2">
                                                            <div className="min-w-0 truncate font-mono">{entry.src}</div>
                                                            <span className="shrink-0 text-[10px] font-semibold text-muted-foreground">
                                                                {entry.count}×
                                                            </span>
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    ) : null}

                                    {detectedPageAssets.images.length ? (
                                        <div className="space-y-2">
                                            <div className="text-[10px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">Images</div>
                                            <div className="grid grid-cols-3 gap-2">
                                                {detectedPageAssets.images.slice(0, 9).map((entry) => (
                                                    <div key={`${entry.src}-${entry.count}`} className="overflow-hidden rounded-xl border border-border bg-card">
                                                        <img src={entry.src} alt="Detected" className="h-20 w-full object-cover" />
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    ) : null}
                                </div>
                            ) : null}
                        </>
                    ) : null}
                </div>
            </div>

            {activeTool === 'colors' && colorPicker ? (
                <div
                    ref={colorPickerRef}
                    className="fixed w-[420px] max-h-[calc(100vh-8rem)] rounded-2xl overflow-hidden z-[240] glass-strong glass-border glass-shadow text-foreground"
                    style={{
                        left: (colorPickerPos?.x ?? 16),
                        top: (colorPickerPos?.y ?? 96),
                    }}
                >
                    <div className="flex items-center justify-between px-4 py-3 border-b border-border">
                        <div className="text-xs font-semibold tracking-wide text-muted-foreground">COLOR PICKER</div>
                        <button
                            type="button"
                            onClick={() => setColorPicker(null)}
                            className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted micro"
                            title="Close"
                        >
                            <Icons.X size={14} />
                        </button>
                    </div>

                    <div className="p-3">
                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                onClick={() => setColorPickerTab('solid')}
                                className={`flex-1 px-3 py-2 rounded-lg text-xs font-semibold border micro ${
                                    colorPickerTab === 'solid'
                                        ? 'bg-background text-foreground border-border'
                                        : 'bg-muted text-muted-foreground border-border hover:bg-muted/80'
                                }`}
                            >
                                Solid
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    if (colorPicker && colorPicker.kind === 'token') {
                                        const parsed = parseTokenClass(colorPicker.fromClass);
                                        const variants = splitVariants(colorPicker.fromClass).slice(0, -1);
                                        setGradientStopTarget('from');
                                        setColorPicker({
                                            kind: 'gradient',
                                            fromRecipe: '',
                                            fromClass: colorPicker.fromClass,
                                            fromUtil: parsed?.util || '',
                                            variants,
                                            radialToken: '',
                                            direction: GRADIENT_DIRECTIONS[3].key,
                                            from: colorPicker.value,
                                            viaEnabled: false,
                                            via: parseValueString('neutral-900'),
                                            to: parseValueString('transparent'),
                                        });
                                    }
                                    setColorPickerTab('linear');
                                }}
                                className={`flex-1 px-3 py-2 rounded-lg text-xs font-semibold border micro ${
                                    colorPickerTab === 'linear'
                                        ? 'bg-background text-foreground border-border'
                                        : 'bg-muted text-muted-foreground border-border hover:bg-muted/80'
                                }`}
                            >
                                Linear
                            </button>
                        </div>
                    </div>

                    {(() => {
                        const applyTokenValue = (next: PickerValue) => {
                            if (!colorPicker || colorPicker.kind !== 'token') return;
                            const toValue = valueToTailwindValue(next);
                            if (!toValue) return;
                            onReplaceColorClass(colorPicker.fromClass, toValue);
                            const nextClass = buildReplacedToken(colorPicker.fromClass, colorPicker.util, toValue);
                            setColorPicker({ ...colorPicker, fromClass: nextClass, value: next });
                        };

                        const applyGradientChange = (next: GradientPickerState) => {
                            if (!colorPicker || colorPicker.kind !== 'gradient') return;
                            const toRecipe = buildGradientRecipe(next);
                            if (!toRecipe) return;

                            if (colorPicker.fromClass) {
                                const source = String(colorPicker.fromClass || '').trim();
                                if (!source) return;
                                const util = String(colorPicker.fromUtil || '').trim();
                                const extra = util === 'text' ? ['text-transparent', 'bg-clip-text'] : [];
                                const variants = Array.isArray(next.variants) ? next.variants.filter(Boolean) : [];
                                const extraTokens = extra.length
                                    ? extra.map((t) => (variants.length ? joinVariants([...variants, t]) : t)).join(' ')
                                    : '';
                                const toTokens = (extraTokens ? `${extraTokens} ${toRecipe}` : toRecipe).trim();
                                onReplaceColorClassWithTokens(source, toTokens);
                                setColorPicker({ ...next, fromClass: undefined, fromUtil: undefined, fromRecipe: toRecipe });
                                return;
                            }

                            const fromRecipe = String(colorPicker.fromRecipe || '').trim();
                            if (!fromRecipe) return;
                            onUpdateGradientRecipe(fromRecipe, toRecipe);
                            setColorPicker({ ...next, fromRecipe: toRecipe });
                        };

                        const activeValue: PickerValue | null = (() => {
                            if (!colorPicker) return null;
                            if (colorPicker.kind === 'token') return colorPicker.value;
                            const stop = gradientStopTarget;
                            return stop === 'from' ? colorPicker.from : stop === 'via' ? colorPicker.via : colorPicker.to;
                        })();

                        const setActiveValue = (next: PickerValue) => {
                            if (!colorPicker) return;
                            if (colorPicker.kind === 'token') {
                                applyTokenValue(next);
                                return;
                            }
                            const stop = gradientStopTarget;
                            const nextState: GradientPickerState = {
                                ...colorPicker,
                                from: stop === 'from' ? next : colorPicker.from,
                                via: stop === 'via' ? next : colorPicker.via,
                                to: stop === 'to' ? next : colorPicker.to,
                            };
                            applyGradientChange(nextState);
                        };

                        const current = activeValue;
                        if (!current) return null;

                        const onPickPalette = (base: string, shade: string) => {
                            setActiveValue({ mode: 'palette', base, shade, opacity: current.opacity || '100' });
                        };

                        const onPickHex = (hex: string) => {
                            const normalized = normalizeHex(hex);
                            if (!normalized) return;
                            setActiveValue({ mode: 'hex', hex: normalized, opacity: current.opacity || '100' });
                        };

                        const onOpacity = (opacity: string) => {
                            const nextOpacity = String(opacity || '100').trim() || '100';
                            if (current.mode === 'palette') setActiveValue({ ...current, opacity: nextOpacity });
                            if (current.mode === 'hex') setActiveValue({ ...current, opacity: nextOpacity });
                            if (current.mode === 'keyword') setActiveValue({ ...current, opacity: nextOpacity });
                        };

                        const selectedHex = current.mode === 'hex'
                            ? normalizeHex(current.hex)
                            : current.mode === 'palette'
                                ? (() => {
                                    const entry = (TW_COLOR_PALETTE as unknown as Record<string, unknown>)[current.base];
                                    if (!entry || typeof entry !== 'object') return '';
                                    const hex = (entry as Record<string, unknown>)[current.shade];
                                    return typeof hex === 'string' ? hex : '';
                                })()
                                : current.mode === 'keyword' && current.keyword === 'white'
                                    ? '#ffffff'
                                    : current.mode === 'keyword' && current.keyword === 'black'
                                        ? '#000000'
                                        : '#3b82f6';

                        const rgb = hexToRgb(selectedHex) || { r: 59, g: 130, b: 246 };

                        const renderPaletteFamilies = () => (
                            <>
                                {COLOR_FAMILIES.map((family) => {
                                    const entry = (TW_COLOR_PALETTE as unknown as Record<string, unknown>)[family];
                                    if (!entry || typeof entry !== 'object') return null;
                                    return (
                                        <div key={family} className="py-2">
                                            <div className="text-[11px] font-semibold text-zinc-400 capitalize">{family}</div>
                                            <div className="mt-2 flex items-center gap-1.5">
                                                {COLOR_SHADE_OPTIONS.map((shade) => {
                                                    const hex = (entry as Record<string, unknown>)[shade];
                                                    if (typeof hex !== 'string') return null;
                                                    const selected = current.mode === 'palette' && current.base === family && current.shade === shade;
                                                    return (
                                                        <button
                                                            key={shade}
                                                            type="button"
                                                            className={`h-6 w-6 rounded-full border ${selected ? 'border-white/70' : 'border-zinc-800'} relative`}
                                                            style={{ backgroundColor: hex }}
                                                            onClick={() => onPickPalette(family, shade)}
                                                            title={`${family}-${shade}`}
                                                        >
                                                            {selected ? (
                                                                <span className="absolute inset-0 flex items-center justify-center text-black">
                                                                    <Icons.Check size={14} className="text-black/70" />
                                                                </span>
                                                            ) : null}
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    );
                                })}
                            </>
                        );

                        const renderCustomControls = () => (
                            <>
                                <div className="text-[11px] font-semibold text-zinc-400">Custom</div>
                                <div className="mt-2 flex items-start gap-3">
                                    <input
                                        type="color"
                                        value={selectedHex}
                                        onChange={(e) => onPickHex(e.target.value)}
                                        className="h-10 w-10 rounded-lg border border-zinc-800 bg-transparent p-0"
                                    />
                                    <div className="flex-1 min-w-0">
                                        <div className="flex items-center gap-2">
                                            <input
                                                value={selectedHex}
                                                onChange={(e) => onPickHex(e.target.value)}
                                                className="flex-1 px-3 py-2 rounded-lg border border-zinc-800 bg-black/30 text-xs text-zinc-200 focus:outline-none"
                                            />
                                            <DropdownSelect
                                                value={String(current.opacity || '100')}
                                                label={`${String(current.opacity || '100')}%`}
                                                onChange={(next) => onOpacity(next)}
                                                options={COLOR_OPACITY_OPTIONS.map((opt) => ({
                                                    value: String(opt),
                                                    label: `${opt}%`,
                                                }))}
                                                triggerClassName="h-9 px-3 text-xs"
                                                contentClassName="min-w-40"
                                            />
                                        </div>

                                        <div className="mt-2 grid grid-cols-3 gap-2">
                                            {(['R', 'G', 'B'] as const).map((label) => {
                                                const v = label === 'R' ? rgb.r : label === 'G' ? rgb.g : rgb.b;
                                                return (
                                                    <div key={label} className="rounded-lg border border-zinc-800 bg-black/30 px-2 py-1.5">
                                                        <div className="text-[10px] text-zinc-500">{label}</div>
                                                        <input
                                                            value={String(v)}
                                                            onChange={(e) => {
                                                                const next = Number.parseInt(e.target.value || '0', 10);
                                                                const nextRgb = {
                                                                    r: label === 'R' ? next : rgb.r,
                                                                    g: label === 'G' ? next : rgb.g,
                                                                    b: label === 'B' ? next : rgb.b,
                                                                };
                                                                onPickHex(rgbToHex(nextRgb.r, nextRgb.g, nextRgb.b));
                                                            }}
                                                            className="mt-0.5 w-full bg-transparent text-xs text-zinc-200 focus:outline-none"
                                                        />
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                </div>
                            </>
                        );

                        const renderPalette = () => (
                            <div className="px-3 pt-3 pb-0 overflow-auto max-h-[calc(100vh-18rem)]">
                                <div className="pb-16">
                                    {renderPaletteFamilies()}
                                </div>

                                <div className="sticky bottom-0 -mx-3 -mb-3 px-3 pt-3 pb-3 border-t border-zinc-800 bg-[#0f0f12]/90 backdrop-blur">
                                    {renderCustomControls()}
                                </div>
                            </div>
                        );

                        const renderLinear = () => {
                            if (!colorPicker || colorPicker.kind !== 'gradient') return null;

                            const directionIdx = Math.max(0, GRADIENT_DIRECTIONS.findIndex((d) => d.key === colorPicker.direction));
                            const directionLabel = GRADIENT_DIRECTIONS[directionIdx]?.label || 'Direction';

                            return (
                                <div className="px-3 pb-3 flex flex-col max-h-[calc(100vh-18rem)]">
                                    <div className="flex-1 overflow-auto pt-3">
                                        {renderPaletteFamilies()}
                                        <div className="mt-3 pt-3 border-t border-zinc-800">
                                            {renderCustomControls()}
                                        </div>
                                    </div>

                                    <div className="shrink-0 mt-3 -mx-3 px-3 pt-3 pb-3 border-t border-border bg-[#0f0f12]/90 backdrop-blur space-y-3">
                                        <div className="rounded-xl border border-border bg-muted p-3 space-y-2">
                                            {(['from', 'via', 'to'] as const).map((stop) => {
                                                const isVia = stop === 'via';
                                                const enabled = stop !== 'via' ? true : colorPicker.viaEnabled;
                                                const value = stop === 'from' ? colorPicker.from : stop === 'via' ? colorPicker.via : colorPicker.to;
                                                const swatch = value.mode === 'hex'
                                                    ? normalizeHex(value.hex)
                                                    : value.mode === 'palette'
                                                        ? (() => {
                                                            const entry = (TW_COLOR_PALETTE as unknown as Record<string, unknown>)[value.base];
                                                            if (!entry || typeof entry !== 'object') return '';
                                                            const hex = (entry as Record<string, unknown>)[value.shade];
                                                            return typeof hex === 'string' ? hex : '';
                                                        })()
                                                        : value.mode === 'keyword' && value.keyword === 'white'
                                                            ? '#ffffff'
                                                            : value.mode === 'keyword' && value.keyword === 'black'
                                                                ? '#000000'
                                                                : 'rgba(255,255,255,0.12)';

                                                return (
                                                    <div
                                                        key={stop}
                                                        className={`flex items-center gap-2 rounded-xl border border-border bg-muted px-3 py-2 micro ${
                                                            gradientStopTarget === stop ? 'ring-2 ring-primary' : ''
                                                        }`}
                                                        onClick={() => setGradientStopTarget(stop)}
                                                    >
                                                        {isVia ? (
                                                            <button
                                                                type="button"
                                                                className={`px-2 py-1 rounded-lg border text-[11px] font-semibold micro ${
                                                                    enabled ? 'border-border bg-background text-foreground' : 'border-border bg-muted text-muted-foreground'
                                                                }`}
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    applyGradientChange({ ...colorPicker, viaEnabled: !colorPicker.viaEnabled });
                                                                }}
                                                                title={enabled ? 'Disable Via' : 'Enable Via'}
                                                            >
                                                                Via
                                                            </button>
                                                        ) : (
                                                            <div className="w-10 text-xs font-semibold text-foreground capitalize">{stop}</div>
                                                        )}
                                                        {!isVia ? null : <div className="sr-only">Via</div>}
                                                        <span className="h-3 w-3 rounded-full border border-border" style={{ backgroundColor: swatch }} />
                                                        <div className="min-w-0 flex-1 text-[11px] font-semibold text-foreground truncate">
                                                            {displayValueLabel(value)}
                                                        </div>
                                                        <DropdownSelect
                                                            value={String(value.opacity || '100')}
                                                            disabled={!enabled}
                                                            label={`${String(value.opacity || '100')}%`}
                                                            onChange={(nextOpacity) => {
                                                                const nextValue = { ...value, opacity: String(nextOpacity || '100') } as PickerValue;
                                                                const nextState: GradientPickerState = {
                                                                    ...colorPicker,
                                                                    from: stop === 'from' ? nextValue : colorPicker.from,
                                                                    via: stop === 'via' ? nextValue : colorPicker.via,
                                                                    to: stop === 'to' ? nextValue : colorPicker.to,
                                                                };
                                                                applyGradientChange(nextState);
                                                            }}
                                                            options={COLOR_OPACITY_OPTIONS.map((opt) => ({
                                                                value: String(opt),
                                                                label: `${opt}%`,
                                                            }))}
                                                            triggerClassName="h-8 px-3 text-[11px]"
                                                            contentClassName="min-w-40"
                                                        />
                                                    </div>
                                                );
                                            })}
                                        </div>

                                        <div className="rounded-xl border border-border bg-muted p-3">
                                            <div className="flex items-center justify-between gap-3">
                                                <div className="text-xs font-semibold text-foreground">Direction</div>
                                                <div className="text-[11px] text-muted-foreground">
                                                    {colorPicker.radialToken ? 'Radial' : directionLabel}
                                                </div>
                                            </div>
                                            <input
                                                type="range"
                                                min={0}
                                                max={GRADIENT_DIRECTIONS.length - 1}
                                                step={1}
                                                disabled={Boolean(colorPicker.radialToken)}
                                                value={directionIdx}
                                                onChange={(e) => {
                                                    const idx = Number.parseInt(e.target.value, 10) || 0;
                                                    const dir = GRADIENT_DIRECTIONS[Math.max(0, Math.min(GRADIENT_DIRECTIONS.length - 1, idx))].key;
                                                    applyGradientChange({ ...colorPicker, direction: dir });
                                                }}
                                                className="mt-3 w-full accent-primary"
                                            />
                                        </div>
                                    </div>
                                </div>
                            );
                        };

                        if (colorPickerTab === 'linear') return renderLinear();
                        return renderPalette();
                    })()}
                </div>
            ) : null}
        </>
    );
}
