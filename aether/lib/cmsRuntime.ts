import { ensureHtmlDocument } from './htmlDocument';

export type CmsSeoBindings = {
    titleField?: string | null;
    descriptionField?: string | null;
    keywordsField?: string | null;
    imageField?: string | null;
};

type CmsItemShape = {
    data?: Record<string, unknown> | null;
    isPublished?: boolean | null;
    is_published?: boolean | null;
};

function valueToString(value: unknown): string {
    if (value === null || value === undefined) return '';
    if (typeof value === 'string') return value;
    if (typeof value === 'number' || typeof value === 'boolean') return String(value);
    if (Array.isArray(value)) return value.map((entry) => valueToString(entry)).filter(Boolean).join(', ');
    try {
        return JSON.stringify(value);
    } catch {
        return String(value);
    }
}

function escapeHtml(value: string) {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function escapeAttr(value: string) {
    return escapeHtml(value).replace(/`/g, '&#96;');
}

function upsertTagInHead(sourceHtml: string, matcher: RegExp, nextTag: string) {
    if (matcher.test(sourceHtml)) {
        return sourceHtml.replace(matcher, nextTag);
    }
    if (/<\/head>/i.test(sourceHtml)) {
        return sourceHtml.replace(/<\/head>/i, `${nextTag}\n</head>`);
    }
    return sourceHtml;
}

export function pickPreferredCmsItem(items: CmsItemShape[]) {
    if (!Array.isArray(items) || items.length === 0) return null;
    const published = items.find((item) => Boolean(item?.isPublished ?? item?.is_published));
    return published || items[0] || null;
}

export function renderCmsTemplate(html: string, data: Record<string, unknown>) {
    const source = ensureHtmlDocument(html || '');
    return source.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, rawKey: string) => {
        const key = String(rawKey || '').trim();
        return escapeHtml(valueToString(data?.[key]));
    });
}

export function applyCmsSeoBindings(html: string, data: Record<string, unknown>, bindings: CmsSeoBindings) {
    let output = ensureHtmlDocument(html || '');

    const titleValue = valueToString(data?.[String(bindings.titleField || '').trim()]);
    if (titleValue) {
        output = upsertTagInHead(output, /<title[^>]*>[\s\S]*?<\/title>/i, `<title>${escapeHtml(titleValue)}</title>`);
    }

    const descriptionValue = valueToString(data?.[String(bindings.descriptionField || '').trim()]);
    if (descriptionValue) {
        output = upsertTagInHead(
            output,
            /<meta[^>]*name=["']description["'][^>]*>/i,
            `<meta name="description" content="${escapeAttr(descriptionValue)}">`
        );
    }

    const keywordsValue = valueToString(data?.[String(bindings.keywordsField || '').trim()]);
    if (keywordsValue) {
        output = upsertTagInHead(
            output,
            /<meta[^>]*name=["']keywords["'][^>]*>/i,
            `<meta name="keywords" content="${escapeAttr(keywordsValue)}">`
        );
    }

    const imageValue = valueToString(data?.[String(bindings.imageField || '').trim()]);
    if (imageValue) {
        output = upsertTagInHead(
            output,
            /<meta[^>]*property=["']og:image["'][^>]*>/i,
            `<meta property="og:image" content="${escapeAttr(imageValue)}">`
        );
    }

    return output;
}

export function renderCmsDynamicPage(args: {
    templateHtml: string;
    itemData?: Record<string, unknown> | null;
    bindings?: CmsSeoBindings;
}) {
    const source = ensureHtmlDocument(args.templateHtml || '');
    const itemData = args.itemData || {};
    const rendered = renderCmsTemplate(source, itemData);
    return applyCmsSeoBindings(rendered, itemData, args.bindings || {});
}
