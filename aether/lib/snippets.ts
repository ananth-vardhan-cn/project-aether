import type { File } from '../types';
import { ensureHtmlDocument, resolveProjectAssetPath } from './htmlDocument';

export type SnippetKind = 'css' | 'html' | 'js' | 'mixed';

export type CodeSnippet = {
    id: string;
    title: string;
    description: string;
    kind: SnippetKind;
    code: string;
    tags: string[];
    page?: string;
    source?: 'section' | 'css' | 'js';
};

const SNIPPETS_FILE_NAME = 'snippets.json';
type GenerateSnippetsOptions = { includeSections?: boolean };

function stableHash(value: string) {
    let hash = 5381;
    for (let i = 0; i < value.length; i += 1) {
        hash = ((hash << 5) + hash) ^ value.charCodeAt(i);
    }
    return Math.abs(hash >>> 0).toString(36);
}

function normalizeFileName(name: string) {
    if (!name) return '';
    if (name.startsWith('./')) return name.slice(2);
    if (name.startsWith('/')) return name.slice(1);
    return name;
}


function makeSnippet(input: Omit<CodeSnippet, 'id'>) {
    const id = stableHash(`${input.title}::${input.page || ''}::${input.kind}::${input.code}`);
    return { ...input, id };
}

function pickSectionTitle(el: Element, fallback: string) {
    const heading = el.querySelector('h1,h2,h3');
    const headingText = heading?.textContent?.trim() ?? '';
    if (headingText) return headingText.slice(0, 80);

    const id = (el.getAttribute('id') || '').trim();
    if (id) return id.slice(0, 80);

    const className = (el.getAttribute('class') || '').trim();
    if (className) {
        const firstClass = className.split(/\s+/)[0] || '';
        if (firstClass) return firstClass.slice(0, 80);
    }

    return fallback;
}

function sectionTags(title: string) {
    const lowered = title.toLowerCase();
    const tags: string[] = ['section'];
    const add = (tag: string) => {
        if (!tags.includes(tag)) tags.push(tag);
    };
    if (lowered.includes('hero')) add('hero');
    if (lowered.includes('pricing')) add('pricing');
    if (lowered.includes('faq')) add('faq');
    if (lowered.includes('testimon')) add('testimonials');
    if (lowered.includes('feature')) add('features');
    if (lowered.includes('footer')) add('footer');
    if (lowered.includes('nav') || lowered.includes('header')) add('header');
    return tags;
}

function extractCssText(doc: Document) {
    return Array.from(doc.querySelectorAll('style'))
        .map((node) => node.textContent || '')
        .join('\n')
        .trim();
}

function extractLocalCssFiles(doc: Document, fileMap: Map<string, File>, pageName: string) {
    const cssContents: string[] = [];
    doc.querySelectorAll('link[rel~="stylesheet"][href]').forEach((node) => {
        const href = (node as HTMLLinkElement).getAttribute('href') || '';
        const resolved = resolveProjectAssetPath(pageName, href);
        if (!resolved) return;
        const file = fileMap.get(resolved);
        if (!file || file.type !== 'css') return;
        if (file.content) cssContents.push(file.content);
    });
    return cssContents.join('\n').trim();
}

function extractScriptText(doc: Document) {
    const inlineScripts = Array.from(doc.querySelectorAll('script'))
        .filter((node) => !(node as HTMLScriptElement).getAttribute('src'))
        .map((node) => node.textContent || '')
        .join('\n')
        .trim();
    return inlineScripts;
}

function extractLocalJsFiles(doc: Document, fileMap: Map<string, File>, pageName: string) {
    const jsContents: string[] = [];
    doc.querySelectorAll('script[src]').forEach((node) => {
        const src = (node as HTMLScriptElement).getAttribute('src') || '';
        const resolved = resolveProjectAssetPath(pageName, src);
        if (!resolved) return;
        const file = fileMap.get(resolved);
        if (!file || file.type !== 'javascript') return;
        if (file.content) jsContents.push(file.content);
    });
    return jsContents.join('\n').trim();
}

type CssRuleBlock = {
    kind: 'rule';
    prelude: string;
    body: string;
    text: string;
};

type CssKeyframesBlock = {
    kind: 'keyframes';
    prelude: string;
    body: string;
    text: string;
    keyframesName?: string;
};

type CssBlock = CssRuleBlock | CssKeyframesBlock;

function isCssWhitespace(ch: string) {
    return ch === ' ' || ch === '\n' || ch === '\r' || ch === '\t' || ch === '\f';
}

function findMatchingBrace(css: string, openBraceIndex: number) {
    let depth = 1;
    let i = openBraceIndex + 1;
    let quote: '"' | "'" | null = null;

    while (i < css.length) {
        const ch = css[i];
        const next = css[i + 1];

        if (quote) {
            if (ch === '\\') {
                i += 2;
                continue;
            }
            if (ch === quote) quote = null;
            i += 1;
            continue;
        }

        if (ch === '"' || ch === "'") {
            quote = ch;
            i += 1;
            continue;
        }

        if (ch === '/' && next === '*') {
            const end = css.indexOf('*/', i + 2);
            if (end === -1) return -1;
            i = end + 2;
            continue;
        }

        if (ch === '{') depth += 1;
        if (ch === '}') {
            depth -= 1;
            if (depth === 0) return i;
        }

        i += 1;
    }

    return -1;
}

function parseCssBlocks(css: string): CssBlock[] {
    const blocks: CssBlock[] = [];
    let i = 0;

    const skipWsAndComments = () => {
        while (i < css.length) {
            const ch = css[i];
            const next = css[i + 1];
            if (isCssWhitespace(ch)) {
                i += 1;
                continue;
            }
            if (ch === '/' && next === '*') {
                const end = css.indexOf('*/', i + 2);
                if (end === -1) {
                    i = css.length;
                    return;
                }
                i = end + 2;
                continue;
            }
            break;
        }
    };

    const findNextDelimiter = () => {
        let quote: '"' | "'" | null = null;
        for (let j = i; j < css.length; j += 1) {
            const ch = css[j];
            const next = css[j + 1];

            if (quote) {
                if (ch === '\\') {
                    j += 1;
                    continue;
                }
                if (ch === quote) quote = null;
                continue;
            }

            if (ch === '"' || ch === "'") {
                quote = ch;
                continue;
            }

            if (ch === '/' && next === '*') {
                const end = css.indexOf('*/', j + 2);
                if (end === -1) return -1;
                j = end + 1;
                continue;
            }

            if (ch === '{' || ch === ';') return j;
        }
        return -1;
    };

    while (i < css.length) {
        skipWsAndComments();
        if (i >= css.length) break;

        const start = i;
        const delimIndex = findNextDelimiter();
        if (delimIndex === -1) break;

        const prelude = css.slice(start, delimIndex).trim();
        const delim = css[delimIndex];

        if (!prelude) {
            i = delimIndex + 1;
            continue;
        }

        if (delim === ';') {
            i = delimIndex + 1;
            continue;
        }

        const openBraceIndex = delimIndex;
        const closeBraceIndex = findMatchingBrace(css, openBraceIndex);
        if (closeBraceIndex === -1) break;

        const text = css.slice(start, closeBraceIndex + 1).trim();
        const body = css.slice(openBraceIndex + 1, closeBraceIndex).trim();

        if (/^@(-webkit-)?keyframes\b/i.test(prelude)) {
            const nameMatch = prelude.match(/^@(?:-webkit-)?keyframes\s+([^{\s]+)/i);
            blocks.push({
                kind: 'keyframes',
                prelude,
                body,
                text,
                keyframesName: nameMatch?.[1],
            });
            i = closeBraceIndex + 1;
            continue;
        }

        if (prelude.startsWith('@')) {
            // Wrapper at-rules (@media, @supports, etc). Recurse into the body and extract nested rules.
            blocks.push(...parseCssBlocks(body));
            i = closeBraceIndex + 1;
            continue;
        }

        blocks.push({ kind: 'rule', prelude, body, text });
        i = closeBraceIndex + 1;
    }

    return blocks;
}

function extractPropertyLinesFromBlock(blockText: string, propertyNeedle: RegExp) {
    const lineNeedle = new RegExp(propertyNeedle.source, propertyNeedle.flags.replace('g', ''));
    const lines = blockText.split('\n');
    const picked = lines
        .filter((line) => lineNeedle.test(line))
        .map((line) => {
            const trimmed = line.trim();
            if (!trimmed) return '';
            return trimmed.endsWith(';') ? trimmed : `${trimmed};`;
        })
        .filter(Boolean);

    if (picked.length) return picked.join('\n').trim();

    const matchNeedle = propertyNeedle.global ? propertyNeedle : new RegExp(propertyNeedle.source, `${propertyNeedle.flags}g`);
    const matches = Array.from(blockText.matchAll(matchNeedle));
    if (!matches.length) return '';
    return matches.map((match) => (match[0].trim().endsWith(';') ? match[0].trim() : `${match[0].trim()};`)).join('\n').trim();
}

function sliceLinesAroundMatch(content: string, needle: RegExp, radius: number) {
    const lines = content.split('\n');
    const index = lines.findIndex((line) => needle.test(line));
    if (index === -1) return '';
    const start = Math.max(0, index - radius);
    const end = Math.min(lines.length, index + radius + 1);
    return lines.slice(start, end).join('\n').trim();
}

function detectCssSnippets(css: string, page: string): CodeSnippet[] {
    const snippets: CodeSnippet[] = [];
    const blocks = parseCssBlocks(css);
    const ruleBlocks = blocks.filter((block): block is CssRuleBlock => block.kind === 'rule');
    const keyframesBlocks = blocks.filter((block): block is CssKeyframesBlock => block.kind === 'keyframes');

    const titleSuffix = (prelude: string) => {
        const trimmed = prelude.trim().replace(/\s+/g, ' ');
        if (!trimmed) return '';
        if (trimmed.length <= 40) return trimmed;
        return `${trimmed.slice(0, 37)}...`;
    };

    const maybeAddRuleSnippets = (input: {
        title: string;
        titleWhenMany?: (block: CssRuleBlock) => string;
        description: string;
        tags: string[];
        test: (block: CssRuleBlock) => boolean;
        format?: (block: CssRuleBlock) => string;
    }) => {
        const matches = ruleBlocks.filter(input.test);
        if (!matches.length) return;

        for (const block of matches) {
            const code = (input.format ? input.format(block) : block.text).trim();
            if (!code) continue;
            snippets.push(makeSnippet({
                title: matches.length > 1
                    ? (input.titleWhenMany ? input.titleWhenMany(block) : `${input.title} (${titleSuffix(block.prelude)})`)
                    : input.title,
                description: input.description,
                kind: 'css',
                code,
                tags: input.tags,
                page,
                source: 'css',
            }));
        }
    };

    const maskBlocks = ruleBlocks.filter((block) => /(mask-image|-webkit-mask-image)\s*:/i.test(block.body));
    for (const block of maskBlocks) {
        const propertiesOnly = extractPropertyLinesFromBlock(block.text, /(mask-image|-webkit-mask-image)\s*:[^;\n}]+;?/gi);
        if (!propertiesOnly) continue;
        const isVertical = /to\s+(top|bottom)/i.test(propertiesOnly);
        snippets.push(makeSnippet({
            title: `${isVertical ? 'Alpha Mask Vertical' : 'Alpha Mask Horizontal'}${maskBlocks.length > 1 ? ` (${titleSuffix(block.prelude)})` : ''}`,
            description: 'Transparent gradient mask that works on any background.',
            kind: 'css',
            code: propertiesOnly,
            tags: ['css', 'mask', 'effects'],
            page,
            source: 'css',
        }));
    }

    const glassBlocks = ruleBlocks.filter((block) => /(backdrop-filter|-webkit-backdrop-filter)\s*:/i.test(block.body));
    for (const block of glassBlocks) {
        snippets.push(makeSnippet({
            title: `Liquid Glass${glassBlocks.length > 1 ? ` (${titleSuffix(block.prelude)})` : ''}`,
            description: 'Glassmorphism layer using backdrop blur.',
            kind: 'css',
            code: block.text,
            tags: ['css', 'glass', 'effects'],
            page,
            source: 'css',
        }));
    }

    maybeAddRuleSnippets({
        title: 'Progressive Blur Top',
        description: 'iOS-style progressive blur overlay fading to transparency.',
        tags: ['css', 'blur', 'effects'],
        test: (block) => (/(backdrop-filter|-webkit-backdrop-filter|filter)\s*:\s*blur\(/i.test(block.body)
            && /(mask-image|-webkit-mask-image)\s*:\s*linear-gradient/i.test(block.body)
            && /\bto\s+bottom\b/i.test(block.body)),
    });

    maybeAddRuleSnippets({
        title: 'Progressive Blur Bottom',
        description: 'iOS-style progressive blur overlay fading to transparency.',
        tags: ['css', 'blur', 'effects'],
        test: (block) => (/(backdrop-filter|-webkit-backdrop-filter|filter)\s*:\s*blur\(/i.test(block.body)
            && /(mask-image|-webkit-mask-image)\s*:\s*linear-gradient/i.test(block.body)
            && /\bto\s+top\b/i.test(block.body)),
    });

    const gradientTextBlocks = ruleBlocks.filter((block) => /background-clip\s*:\s*text/i.test(block.body) || /-webkit-background-clip\s*:\s*text/i.test(block.body));
    for (const block of gradientTextBlocks) {
        const propertiesOnly = extractPropertyLinesFromBlock(
            block.text,
            /(background\s*:[^;\n}]+|-webkit-background-clip\s*:\s*text|background-clip\s*:\s*text|-webkit-text-fill-color\s*:[^;\n}]+)\s*;?/gi
        );
        if (!propertiesOnly) continue;
        snippets.push(makeSnippet({
            title: `Gradient Text${gradientTextBlocks.length > 1 ? ` (${titleSuffix(block.prelude)})` : ''}`,
            description: 'Gradient-filled text using background clip.',
            kind: 'css',
            code: propertiesOnly,
            tags: ['css', 'typography', 'effects'],
            page,
            source: 'css',
        }));
    }

    maybeAddRuleSnippets({
        title: 'Border Gradient',
        description: 'Gradient border using layered backgrounds and background-clip.',
        tags: ['css', 'border', 'gradient', 'effects'],
        test: (block) => /linear-gradient\(/i.test(block.body)
            && /background-clip\s*:\s*(padding-box|content-box)/i.test(block.body)
            && /\bborder\b\s*:\s*[^;\n}]*transparent/i.test(block.body),
    });

    maybeAddRuleSnippets({
        title: 'Glow Shadow',
        description: 'Soft glow effect using box-shadow.',
        tags: ['css', 'shadow', 'glow', 'effects'],
        test: (block) => /\bbox-shadow\b\s*:\s*[^;\n}]*rgba?\(/i.test(block.body)
            && /\bbox-shadow\b\s*:\s*[^;\n}]*\b(2\d|3\d|4\d|5\d|6\d|7\d|8\d|9\d)\b/i.test(block.body),
    });

    maybeAddRuleSnippets({
        title: 'Drop Shadow',
        description: 'Drop shadow using filter: drop-shadow().',
        tags: ['css', 'shadow', 'effects'],
        test: (block) => /\bfilter\b\s*:\s*[^;\n}]*drop-shadow\(/i.test(block.body),
    });

    maybeAddRuleSnippets({
        title: 'Smooth Scroll',
        description: 'Smooth scrolling behavior for anchor navigation.',
        tags: ['css', 'scroll', 'ui'],
        test: (block) => /\bscroll-behavior\b\s*:\s*smooth/i.test(block.body),
        format: (block) => extractPropertyLinesFromBlock(block.text, /\bscroll-behavior\b\s*:\s*smooth\s*;?/gi) || block.text,
    });

    // Hover transform snippets: include a base rule (if found) plus the hover rule.
    const hoverTransformBlocks = ruleBlocks.filter((block) => /:hover\b/i.test(block.prelude) && /\btransform\b\s*:/i.test(block.body));
    if (hoverTransformBlocks.length) {
        const stripHover = (selector: string) => selector.replace(/:hover\b/gi, '').trim();
        const hasMultipleSelectors = (prelude: string) => prelude.split(',').map((p) => p.trim()).filter(Boolean).length > 1;

        for (const hoverBlock of hoverTransformBlocks) {
            if (hasMultipleSelectors(hoverBlock.prelude)) continue;
            const baseSelector = stripHover(hoverBlock.prelude);
            if (!baseSelector || baseSelector === hoverBlock.prelude) continue;
            const baseRule = ruleBlocks.find((block) => block.prelude.trim() === baseSelector && !/:hover\b/i.test(block.prelude));
            const code = [baseRule?.text, hoverBlock.text].filter(Boolean).join('\n\n').trim();
            if (!code) continue;

            snippets.push(makeSnippet({
                title: `Hover Transform${hoverTransformBlocks.length > 1 ? ` (${titleSuffix(baseSelector)})` : ''}`,
                description: 'Hover interaction using transform + transition.',
                kind: 'css',
                code,
                tags: ['css', 'hover', 'interaction', 'effects'],
                page,
                source: 'css',
            }));
        }
    }

    const scrollbarBlocks = ruleBlocks.filter((block) => /::-webkit-scrollbar/i.test(block.prelude));
    if (scrollbarBlocks.length) {
        const groups = new Map<string, string[]>();
        const baseForSelector = (selector: string) => {
            const idx = selector.toLowerCase().indexOf('::-webkit-scrollbar');
            if (idx === -1) return null;
            const base = selector.slice(0, idx).trim();
            return base || '::-webkit-scrollbar';
        };

        for (const block of scrollbarBlocks) {
            const selectors = block.prelude.split(',').map((part) => part.trim());
            const base = selectors.map(baseForSelector).find(Boolean) || '::-webkit-scrollbar';
            const existing = groups.get(base) || [];
            existing.push(block.text);
            groups.set(base, existing);
        }

        const entries = Array.from(groups.entries());
        for (const [base, texts] of entries) {
            const title = entries.length === 1 ? 'Custom Scrollbar' : `Custom Scrollbar (${base})`;
            snippets.push(makeSnippet({
                title,
                description: 'Custom scrollbar styling (WebKit-based browsers).',
                kind: 'css',
                code: texts.join('\n\n').trim(),
                tags: ['css', 'scrollbar', 'ui'],
                page,
                source: 'css',
            }));
        }
    }

    if (keyframesBlocks.length) {
        for (const keyframes of keyframesBlocks) {
            const name = keyframes.keyframesName?.trim() || '';
            const nameNeedle = name ? new RegExp(`\\b${name.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\\\$&')}\\b`) : null;
            const references = nameNeedle
                ? ruleBlocks.filter((block) => /\banimation\b|\banimation-name\b/i.test(block.body) && nameNeedle.test(block.body)).slice(0, 2)
                : [];

            snippets.push(makeSnippet({
                title: name ? `Animation Keyframe: ${name}` : 'Animation Keyframe',
                description: 'Reusable keyframe animation block.',
                kind: 'css',
                code: [keyframes.text, ...references.map((ref) => ref.text)].join('\n\n').trim(),
                tags: ['css', 'animation', 'effects'],
                page,
                source: 'css',
            }));
        }
    }

    return snippets;
}

function detectJsSnippets(js: string, page: string): CodeSnippet[] {
    const snippets: CodeSnippet[] = [];
    if (!js.trim()) return snippets;

    if (js.includes('IntersectionObserver')) {
        const block = sliceLinesAroundMatch(js, /IntersectionObserver/, 28);
        if (block) {
            snippets.push(makeSnippet({
                title: 'Animation on Scroll',
                description: 'Reveal/animate elements on scroll using IntersectionObserver.',
                kind: 'js',
                code: block,
                tags: ['js', 'animation', 'scroll'],
                page,
                source: 'js',
            }));
        }
    }

    return snippets;
}

function generateSectionSnippets(doc: Document, page: string): CodeSnippet[] {
    const snippets: CodeSnippet[] = [];

    const push = (el: Element, titleFallback: string) => {
        const title = pickSectionTitle(el, titleFallback);
        const code = (el as HTMLElement).outerHTML?.trim() ?? '';
        if (!code) return;
        if (code.length > 20000) return;

        snippets.push(makeSnippet({
            title,
            description: 'A page section extracted from the generated HTML.',
            kind: 'html',
            code,
            tags: sectionTags(title),
            page,
            source: 'section',
        }));
    };

    const header = doc.querySelector('header');
    if (header) push(header, 'Header');

    const main = doc.querySelector('main') || doc.body;
    const sections = Array.from(main.querySelectorAll(':scope > section'));
    if (sections.length) {
        sections.slice(0, 12).forEach((section, index) => push(section, `Section ${index + 1}`));
    } else {
        const children = Array.from((main as Element).children || []);
        children
            .filter((child) => !['script', 'style'].includes(child.tagName.toLowerCase()))
            .slice(0, 10)
            .forEach((child, index) => push(child, `Block ${index + 1}`));
    }

    const footer = doc.querySelector('footer');
    if (footer) push(footer, 'Footer');

    return snippets;
}

export function generateSnippets(files: File[], options: GenerateSnippetsOptions = {}): CodeSnippet[] {
    const normalizedFiles = files
        .map((file) => ({ ...file, name: normalizeFileName(file.name) }))
        .filter((file) => file.name && file.name !== SNIPPETS_FILE_NAME);

    const fileMap = new Map(normalizedFiles.map((file) => [file.name, file]));
    const htmlFiles = normalizedFiles.filter((file) => file.name.toLowerCase().endsWith('.html'));
    const includeSections = options.includeSections === true;

    const dedupe = new Map<string, CodeSnippet>();
    const addAll = (items: CodeSnippet[]) => {
        items.forEach((snippet) => {
            if (!snippet.code?.trim()) return;
            dedupe.set(snippet.id, snippet);
        });
    };

    for (const file of htmlFiles) {
        const page = file.name;
        const doc = new DOMParser().parseFromString(ensureHtmlDocument(file.content), 'text/html');
        if (includeSections) addAll(generateSectionSnippets(doc, page));

        const cssCombined = [
            extractCssText(doc),
            extractLocalCssFiles(doc, fileMap, page),
        ].filter(Boolean).join('\n').trim();
        if (cssCombined) addAll(detectCssSnippets(cssCombined, page));

        const jsCombined = [
            extractScriptText(doc),
            extractLocalJsFiles(doc, fileMap, page),
        ].filter(Boolean).join('\n').trim();
        if (jsCombined) addAll(detectJsSnippets(jsCombined, page));
    }

    // Also scan standalone .js and .css files for patterns (when no HTML references exist).
    for (const file of normalizedFiles) {
        if (file.type === 'css') {
            addAll(detectCssSnippets(file.content || '', file.name));
        }
        if (file.type === 'javascript') {
            addAll(detectJsSnippets(file.content || '', file.name));
        }
    }

    const all = Array.from(dedupe.values());
    all.sort((a, b) => {
        const score = (s: CodeSnippet) => (s.source === 'section' ? 0 : s.source === 'css' ? 1 : 2);
        const diff = score(a) - score(b);
        if (diff !== 0) return diff;
        return a.title.localeCompare(b.title);
    });
    return all;
}
