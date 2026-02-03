export type DetectedAsset = {
    kind: 'image' | 'video' | 'embed';
    src: string;
    count: number;
    label?: string;
};

export type DetectedPageAssets = {
    images: DetectedAsset[];
    videos: DetectedAsset[];
    embeds: DetectedAsset[];
};

function pushCount(map: Map<string, { count: number; label?: string }>, src: string, label?: string) {
    const key = (src || '').trim();
    if (!key) return;
    const prev = map.get(key);
    if (prev) {
        prev.count += 1;
        if (!prev.label && label) prev.label = label;
        return;
    }
    map.set(key, { count: 1, label });
}

export function detectPageAssets(html: string): DetectedPageAssets {
    const source = String(html || '');
    if (!source.trim()) return { images: [], videos: [], embeds: [] };

    const images = new Map<string, { count: number; label?: string }>();
    const videos = new Map<string, { count: number; label?: string }>();
    const embeds = new Map<string, { count: number; label?: string }>();

    try {
        const doc = new DOMParser().parseFromString(source, 'text/html');
        if (!doc) return { images: [], videos: [], embeds: [] };

        doc.querySelectorAll('img[src]').forEach((node) => {
            const src = (node.getAttribute('src') || '').trim();
            pushCount(images, src);
        });

        doc.querySelectorAll('video[src]').forEach((node) => {
            const src = (node.getAttribute('src') || '').trim();
            pushCount(videos, src);
        });

        doc.querySelectorAll('video source[src]').forEach((node) => {
            const src = (node.getAttribute('src') || '').trim();
            pushCount(videos, src);
        });

        // Generic embeds
        doc.querySelectorAll('iframe[src], embed[src], object[data]').forEach((node) => {
            const attr = node.tagName.toLowerCase() === 'object' ? 'data' : 'src';
            const src = (node.getAttribute(attr) || '').trim();
            pushCount(embeds, src);
        });

        // UnicornStudio embeds (treat as embeds even though they are often backgrounds)
        doc.querySelectorAll('[data-us-project]').forEach((node) => {
            const projectId = (node.getAttribute('data-us-project') || '').trim();
            if (!projectId) return;
            pushCount(embeds, `unicorn:${projectId}`, 'Unicorn');
        });
    } catch {
        return { images: [], videos: [], embeds: [] };
    }

    const toList = (map: Map<string, { count: number; label?: string }>, kind: DetectedAsset['kind']) =>
        Array.from(map.entries())
            .map(([src, meta]) => ({ kind, src, count: meta.count, label: meta.label } satisfies DetectedAsset))
            .sort((a, b) => b.count - a.count || a.src.localeCompare(b.src));

    return {
        images: toList(images, 'image'),
        videos: toList(videos, 'video'),
        embeds: toList(embeds, 'embed'),
    };
}

