export function ensureHtmlDocument(html: string) {
    const trimmed = html?.trim() ?? '';
    if (!trimmed) {
        return '<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>';
    }
    if (/<html[\\s>]/i.test(trimmed)) return trimmed;
    return `<!doctype html><html><head><meta charset="utf-8"></head><body>${trimmed}</body></html>`;
}

function isExternalAssetUrl(value: string) {
    const trimmed = value.trim();
    if (!trimmed) return true;
    if (trimmed.startsWith('#')) return true;
    if (trimmed.startsWith('data:')) return true;
    if (trimmed.startsWith('blob:')) return true;
    if (trimmed.startsWith('mailto:')) return true;
    if (trimmed.startsWith('tel:')) return true;
    if (trimmed.startsWith('javascript:')) return true;
    if (trimmed.startsWith('//')) return true;
    if (/^[a-zA-Z][a-zA-Z\\d+.-]*:/.test(trimmed)) return true;
    return false;
}

function stripUrlDecorators(value: string) {
    const hashIndex = value.indexOf('#');
    const withoutHash = hashIndex === -1 ? value : value.slice(0, hashIndex);
    const queryIndex = withoutHash.indexOf('?');
    return queryIndex === -1 ? withoutHash : withoutHash.slice(0, queryIndex);
}

function normalizePath(path: string) {
    const parts = path.split('/').filter(Boolean);
    const stack: string[] = [];
    for (const part of parts) {
        if (part === '.') continue;
        if (part === '..') {
            stack.pop();
            continue;
        }
        stack.push(part);
    }
    return stack.join('/');
}

export function resolveProjectAssetPath(pageName: string, url: string) {
    const trimmed = url.trim();
    if (!trimmed || isExternalAssetUrl(trimmed)) return null;

    const cleaned = stripUrlDecorators(trimmed);
    if (!cleaned) return null;

    if (cleaned.startsWith('/')) {
        return normalizePath(cleaned.slice(1));
    }

    const baseDir = pageName.includes('/') ? pageName.slice(0, pageName.lastIndexOf('/') + 1) : '';
    return normalizePath(`${baseDir}${cleaned}`);
}

