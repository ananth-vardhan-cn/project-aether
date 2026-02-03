import type { File } from '../types';
import { ensureHtmlDocument, resolveProjectAssetPath } from './htmlDocument';

export type PreviewPipelineConfig = {
    injectAttr: string;
    idAttr: string;
    selectedAttr: string;
    hoverAttr: string;
    inlineOrigHrefAttr: string;
    inlineOrigSrcAttr: string;
    bridgeScript?: string;
};

function ensureTailwindCdnScript(doc: Document, head: HTMLHeadElement, config: PreviewPipelineConfig) {
    const hasTailwind = Array.from(doc.querySelectorAll('script')).some((script) =>
        (script.getAttribute('src') || '').includes('cdn.tailwindcss.com')
    );
    if (hasTailwind) return;

    const tailwind = doc.createElement('script');
    tailwind.setAttribute('src', 'https://cdn.tailwindcss.com');
    tailwind.setAttribute(config.injectAttr, 'tailwind');
    head.appendChild(tailwind);
}

export function inlineProjectAssetsForSrcDoc(html: string, files: File[], pageName: string, config: PreviewPipelineConfig) {
    const doc = new DOMParser().parseFromString(ensureHtmlDocument(html), 'text/html');
    const fileMap = new Map(files.map((file) => [file.name, file]));

    doc.querySelectorAll('link[rel~="stylesheet"][href]').forEach((node) => {
        const link = node as HTMLLinkElement;
        if (link.getAttribute(config.inlineOrigHrefAttr)) return;
        const href = link.getAttribute('href') || '';
        const resolved = resolveProjectAssetPath(pageName, href);
        if (!resolved) return;
        const match = fileMap.get(resolved);
        if (!match || match.type !== 'css') return;
        link.setAttribute(config.inlineOrigHrefAttr, href);
        link.setAttribute('href', `data:text/css;charset=utf-8,${encodeURIComponent(match.content || '')}`);
    });

    doc.querySelectorAll('script[src]').forEach((node) => {
        const script = node as HTMLScriptElement;
        if (script.getAttribute(config.inlineOrigSrcAttr)) return;
        const src = script.getAttribute('src') || '';
        const resolved = resolveProjectAssetPath(pageName, src);
        if (!resolved) return;
        const match = fileMap.get(resolved);
        if (!match || (match.type !== 'javascript' && match.type !== 'typescript')) return;
        script.setAttribute(config.inlineOrigSrcAttr, src);
        script.setAttribute('src', `data:text/javascript;charset=utf-8,${encodeURIComponent(match.content || '')}`);
    });

    return '<!doctype html>\n' + doc.documentElement.outerHTML;
}

export function injectPreviewRuntime(html: string, config: PreviewPipelineConfig) {
    const doc = new DOMParser().parseFromString(ensureHtmlDocument(html), 'text/html');
    const head = doc.head || doc.getElementsByTagName('head')[0];
    ensureTailwindCdnScript(doc, head, config);

    return '<!doctype html>\n' + doc.documentElement.outerHTML;
}

export function injectDesignBridge(html: string, config: PreviewPipelineConfig) {
    const bridgeScript = config.bridgeScript;
    if (!bridgeScript) return injectPreviewRuntime(html, config);

    const doc = new DOMParser().parseFromString(ensureHtmlDocument(html), 'text/html');
    const head = doc.head || doc.getElementsByTagName('head')[0];
    const body = doc.body || doc.getElementsByTagName('body')[0];
    ensureTailwindCdnScript(doc, head, config);

    const style = doc.createElement('style');
    style.setAttribute(config.injectAttr, 'studio-style');
    style.textContent = `[${config.selectedAttr}="true"]{outline:2px solid rgba(163,230,53,0.95)!important;outline-offset:2px!important}[${config.hoverAttr}="true"]{outline:2px dashed rgba(163,230,53,0.65)!important;outline-offset:2px!important}`;
    head.appendChild(style);

    const bridge = doc.createElement('script');
    bridge.setAttribute(config.injectAttr, 'design-bridge');
    bridge.textContent = bridgeScript;
    body.appendChild(bridge);

    return '<!doctype html>\n' + doc.documentElement.outerHTML;
}

export function stripStudioArtifacts(html: string, config: PreviewPipelineConfig) {
    const doc = new DOMParser().parseFromString(ensureHtmlDocument(html), 'text/html');
    doc.querySelectorAll(`link[${config.inlineOrigHrefAttr}]`).forEach((node) => {
        const link = node as HTMLLinkElement;
        const original = link.getAttribute(config.inlineOrigHrefAttr);
        if (original != null) link.setAttribute('href', original);
        link.removeAttribute(config.inlineOrigHrefAttr);
    });
    doc.querySelectorAll(`script[${config.inlineOrigSrcAttr}]`).forEach((node) => {
        const script = node as HTMLScriptElement;
        const original = script.getAttribute(config.inlineOrigSrcAttr);
        if (original != null) script.setAttribute('src', original);
        script.removeAttribute(config.inlineOrigSrcAttr);
    });
    doc.querySelectorAll(`[${config.injectAttr}]`).forEach((node) => node.remove());
    doc.querySelectorAll(`[${config.idAttr}]`).forEach((node) => node.removeAttribute(config.idAttr));
    doc.querySelectorAll(`[${config.selectedAttr}]`).forEach((node) => node.removeAttribute(config.selectedAttr));
    doc.querySelectorAll(`[${config.hoverAttr}]`).forEach((node) => node.removeAttribute(config.hoverAttr));
    return '<!doctype html>\n' + doc.documentElement.outerHTML;
}

export function annotateHtmlForCodeMapping(html: string, config: PreviewPipelineConfig) {
    const source = html ?? '';
    if (!source.trim()) return source;
    if (source.includes(config.idAttr)) return source;

    const bodyOpenMatch = source.match(/<body\b[^>]*>/i);
    if (!bodyOpenMatch || bodyOpenMatch.index == null) return source;
    const bodyOpenStart = bodyOpenMatch.index;
    const bodyOpenEnd = bodyOpenStart + bodyOpenMatch[0].length;

    const bodyCloseMatch = source.match(/<\/body\s*>/i);
    const bodyCloseStart = bodyCloseMatch?.index ?? source.length;

    const prefix = source.slice(0, bodyOpenEnd);
    const body = source.slice(bodyOpenEnd, bodyCloseStart);
    const suffix = source.slice(bodyCloseStart);

    const excluded = new Set(['html', 'head', 'body', 'script', 'style']);
    const skipContent = new Set(['template', 'textarea', 'title', 'xmp', 'plaintext', 'noembed', 'noframes']);
    let counter = 1;

    const findTagEnd = (input: string, startIndex: number) => {
        let quote: '"' | "'" | null = null;
        for (let idx = startIndex; idx < input.length; idx += 1) {
            const ch = input[idx];
            if (quote) {
                if (ch === '\\') {
                    idx += 1;
                    continue;
                }
                if (ch === quote) quote = null;
                continue;
            }
            if (ch === '"' || ch === "'") {
                quote = ch;
                continue;
            }
            if (ch === '>') return idx;
        }
        return -1;
    };

    const injectIntoStartTag = (tagText: string) => {
        if (new RegExp(`\\b${config.idAttr}\\s*=`, 'i').test(tagText)) return tagText;
        const insertion = ` ${config.idAttr}="aether-${counter++}"`;
        if (tagText.endsWith('/>')) return `${tagText.slice(0, -2)}${insertion} />`;
        if (tagText.endsWith('>')) return `${tagText.slice(0, -1)}${insertion}>`;
        return `${tagText}${insertion}`;
    };

    const consumeThroughClosingTag = (tagName: string, fromIndex: number) => {
        const closeNeedle = new RegExp(`</\\s*${tagName}\\s*>`, 'i');
        const rest = body.slice(fromIndex);
        const closeMatch = rest.match(closeNeedle);
        if (!closeMatch || closeMatch.index == null) {
            return { slice: rest, nextIndex: body.length, hasClose: false };
        }
        const closeStart = fromIndex + closeMatch.index;
        const closeEnd = closeStart + closeMatch[0].length;
        return { slice: body.slice(fromIndex, closeEnd), nextIndex: closeEnd, hasClose: true };
    };

    let out = '';
    let i = 0;
    while (i < body.length) {
        const lt = body.indexOf('<', i);
        if (lt === -1) {
            out += body.slice(i);
            break;
        }
        out += body.slice(i, lt);

        if (body.startsWith('<!--', lt)) {
            const end = body.indexOf('-->', lt + 4);
            if (end === -1) {
                out += body.slice(lt);
                break;
            }
            out += body.slice(lt, end + 3);
            i = end + 3;
            continue;
        }

        if (body.startsWith('</', lt) || body.startsWith('<!', lt)) {
            const end = findTagEnd(body, lt + 2);
            if (end === -1) {
                out += body.slice(lt);
                break;
            }
            out += body.slice(lt, end + 1);
            i = end + 1;
            continue;
        }

        const end = findTagEnd(body, lt + 1);
        if (end === -1) {
            out += body.slice(lt);
            break;
        }

        const tagText = body.slice(lt, end + 1);
        const nameMatch = tagText.match(/^<\s*([a-zA-Z0-9:-]+)/);
        const tagName = (nameMatch?.[1] || '').toLowerCase();

        if (!tagName) {
            out += tagText;
            i = end + 1;
            continue;
        }

        if (tagName === 'script' || tagName === 'style') {
            out += tagText;
            const consumed = consumeThroughClosingTag(tagName, end + 1);
            out += consumed.slice;
            if (!consumed.hasClose) break;
            i = consumed.nextIndex;
            continue;
        }

        if (skipContent.has(tagName)) {
            out += injectIntoStartTag(tagText);
            const consumed = consumeThroughClosingTag(tagName, end + 1);
            out += consumed.slice;
            if (!consumed.hasClose) break;
            i = consumed.nextIndex;
            continue;
        }

        if (excluded.has(tagName)) {
            out += tagText;
            i = end + 1;
            continue;
        }

        out += injectIntoStartTag(tagText);
        i = end + 1;
    }

    return `${prefix}${out}${suffix}`;
}

export function editorLanguageForFileName(fileName: string) {
    const lowered = (fileName || '').toLowerCase();
    if (lowered.endsWith('.html') || lowered.endsWith('.htm')) return 'html' as const;
    if (lowered.endsWith('.css')) return 'css' as const;
    if (lowered.endsWith('.js')) return 'javascript' as const;
    if (lowered.endsWith('.json')) return 'json' as const;
    return 'text' as const;
}

export function fileTypeForFileName(fileName: string): File['type'] {
    const lowered = (fileName || '').toLowerCase();
    if (lowered.endsWith('.css')) return 'css';
    if (lowered.endsWith('.js')) return 'javascript';
    if (lowered.endsWith('.json')) return 'json';
    return 'html';
}
