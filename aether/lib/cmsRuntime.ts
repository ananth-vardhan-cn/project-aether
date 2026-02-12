import { ensureHtmlDocument } from './htmlDocument';

export type CmsSeoBindings = {
    titleField?: string | null;
    descriptionField?: string | null;
    keywordsField?: string | null;
    imageField?: string | null;
    canonicalUrl?: string | null;
};

export type CmsItemSelectionOptions = {
    publishedOnly?: boolean;
    allowDraftFallback?: boolean;
};

type CmsItemShape = {
    id?: string | null;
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

function firstNonEmpty(values: Array<unknown>) {
    for (const value of values) {
        const next = valueToString(value).trim();
        if (next) return next;
    }
    return '';
}

function normalizeCmsSlug(input: string) {
    return String(input || '')
        .toLowerCase()
        .trim()
        .replace(/\s+/g, '-')
        .replace(/[^a-z0-9-]/g, '')
        .replace(/-+/g, '-')
        .replace(/^-+|-+$/g, '');
}

function cmsItemPublished(item: CmsItemShape | null | undefined) {
    return Boolean(item?.isPublished ?? item?.is_published);
}

function cmsItemSlug(item: CmsItemShape | null | undefined) {
    if (!item?.data || typeof item.data !== 'object') return '';
    const raw = valueToString(item.data.slug);
    return normalizeCmsSlug(raw);
}

export function pickPreferredCmsItem(items: CmsItemShape[], options?: CmsItemSelectionOptions) {
    if (!Array.isArray(items) || items.length === 0) return null;
    const allowDraftFallback = options?.allowDraftFallback !== false;
    const publishedOnly = Boolean(options?.publishedOnly);

    const published = items.find((item) => cmsItemPublished(item));
    if (published) return published;
    if (publishedOnly || !allowDraftFallback) return null;
    return items[0] || null;
}

export function pickCmsItemBySlug(
    items: CmsItemShape[],
    itemSlug: string,
    options?: CmsItemSelectionOptions
) {
    if (!Array.isArray(items) || items.length === 0) return null;
    const normalized = normalizeCmsSlug(String(itemSlug || ''));
    if (!normalized) return pickPreferredCmsItem(items, options);

    const matches = items.filter((item) => cmsItemSlug(item) === normalized);
    if (matches.length > 0) {
        return pickPreferredCmsItem(matches, options);
    }

    return pickPreferredCmsItem(items, options);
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

    const titleValue = firstNonEmpty([
        data?.[String(bindings.titleField || '').trim()],
        data?.title,
        data?.name,
    ]);
    if (titleValue) {
        output = upsertTagInHead(output, /<title[^>]*>[\s\S]*?<\/title>/i, `<title>${escapeHtml(titleValue)}</title>`);
        output = upsertTagInHead(
            output,
            /<meta[^>]*property=["']og:title["'][^>]*>/i,
            `<meta property="og:title" content="${escapeAttr(titleValue)}">`
        );
        output = upsertTagInHead(
            output,
            /<meta[^>]*name=["']twitter:title["'][^>]*>/i,
            `<meta name="twitter:title" content="${escapeAttr(titleValue)}">`
        );
    }

    const descriptionValue = firstNonEmpty([
        data?.[String(bindings.descriptionField || '').trim()],
        data?.description,
        data?.excerpt,
        data?.text,
    ]);
    if (descriptionValue) {
        output = upsertTagInHead(
            output,
            /<meta[^>]*name=["']description["'][^>]*>/i,
            `<meta name="description" content="${escapeAttr(descriptionValue)}">`
        );
        output = upsertTagInHead(
            output,
            /<meta[^>]*property=["']og:description["'][^>]*>/i,
            `<meta property="og:description" content="${escapeAttr(descriptionValue)}">`
        );
        output = upsertTagInHead(
            output,
            /<meta[^>]*name=["']twitter:description["'][^>]*>/i,
            `<meta name="twitter:description" content="${escapeAttr(descriptionValue)}">`
        );
    }

    const keywordsValue = firstNonEmpty([
        data?.[String(bindings.keywordsField || '').trim()],
        data?.keywords,
        data?.slug,
    ]);
    if (keywordsValue) {
        output = upsertTagInHead(
            output,
            /<meta[^>]*name=["']keywords["'][^>]*>/i,
            `<meta name="keywords" content="${escapeAttr(keywordsValue)}">`
        );
    }

    const imageValue = firstNonEmpty([
        data?.[String(bindings.imageField || '').trim()],
        data?.image,
        data?.thumbnail,
    ]);
    if (imageValue) {
        output = upsertTagInHead(
            output,
            /<meta[^>]*property=["']og:image["'][^>]*>/i,
            `<meta property="og:image" content="${escapeAttr(imageValue)}">`
        );
        output = upsertTagInHead(
            output,
            /<meta[^>]*name=["']twitter:image["'][^>]*>/i,
            `<meta name="twitter:image" content="${escapeAttr(imageValue)}">`
        );
    }

    output = upsertTagInHead(
        output,
        /<meta[^>]*name=["']twitter:card["'][^>]*>/i,
        `<meta name="twitter:card" content="${imageValue ? 'summary_large_image' : 'summary'}">`
    );

    output = upsertTagInHead(
        output,
        /<meta[^>]*property=["']og:type["'][^>]*>/i,
        `<meta property="og:type" content="article">`
    );

    const canonicalValue = firstNonEmpty([bindings.canonicalUrl]);
    if (canonicalValue) {
        output = upsertTagInHead(
            output,
            /<link[^>]*rel=["']canonical["'][^>]*>/i,
            `<link rel="canonical" href="${escapeAttr(canonicalValue)}">`
        );
        output = upsertTagInHead(
            output,
            /<meta[^>]*property=["']og:url["'][^>]*>/i,
            `<meta property="og:url" content="${escapeAttr(canonicalValue)}">`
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
