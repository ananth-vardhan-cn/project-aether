'use client';

import { DEFAULT_BACKGROUND_PRESETS } from '@/lib/background-presets';
import type { BackgroundPreset } from '@/lib/background-presets';

export type { BackgroundPreset };

export type BackgroundScope = 'page' | 'hero';

export type ActiveBackground =
    | { kind: 'unicornstudio'; projectId: string; alphaMask?: number; scope?: BackgroundScope }
    | { kind: 'video'; url: string; scope?: BackgroundScope }
    | { kind: 'image'; url: string; credit?: { name: string; url?: string; imageUrl?: string }; scope?: BackgroundScope }
    | null;

export const BACKGROUND_PRESETS: BackgroundPreset[] = DEFAULT_BACKGROUND_PRESETS;

const AETHER_ATTR = 'data-aether-background';
const AETHER_URL_ATTR = 'data-aether-background-url';
const AETHER_SCOPE_ATTR = 'data-aether-background-scope';
const AETHER_CREDIT_NAME_ATTR = 'data-aether-credit-name';
const AETHER_CREDIT_URL_ATTR = 'data-aether-credit-url';
const AETHER_CREDIT_IMAGE_ATTR = 'data-aether-credit-image-url';

const clampAlphaMask = (value: unknown, fallback: number) => {
    const n = typeof value === 'number' ? value : Number.parseInt(String(value ?? ''), 10);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(0, Math.min(100, Math.round(n)));
};

const preserveDoctype = (originalHtml: string, serializedHtml: string) => {
    const match = /<!doctype[^>]*>/i.exec(originalHtml);
    if (!match) return serializedHtml;
    // Keep the original doctype string so we don't churn formatting unnecessarily.
    return `${match[0]}\n${serializedHtml}`;
};

function normalizeScope(raw: string | null | undefined, wrapperClassName?: string): BackgroundScope {
    const value = String(raw || '').trim().toLowerCase();
    if (value === 'hero') return 'hero';
    if (value === 'page') return 'page';
    const cls = String(wrapperClassName || '').toLowerCase();
    if (cls.includes(' absolute ')) return 'hero';
    if (cls.includes(' fixed ')) return 'page';
    if (cls.split(/\s+/).includes('absolute')) return 'hero';
    if (cls.split(/\s+/).includes('fixed')) return 'page';
    return 'page';
}

export function getActiveBackgroundFromHtml(html: string): ActiveBackground {
    const source = String(html || '');
    if (!source.trim()) return null;

    // Prefer DOM parsing over regex so attribute ordering/formatting doesn't break detection.
    try {
        const doc = new DOMParser().parseFromString(source, 'text/html');
        const root = doc.documentElement;
        if (!root) return null;

        const wrapper = doc.querySelector(`[${AETHER_ATTR}], .aura-background-component, .aether-background-component`);
        if (!wrapper) return null;

        const kind = (wrapper.getAttribute(AETHER_ATTR) || '').trim().toLowerCase();
        const scope = normalizeScope(wrapper.getAttribute(AETHER_SCOPE_ATTR), wrapper.getAttribute('class') || '');
        const alphaMaskRaw = wrapper.getAttribute('data-alpha-mask');
        const alphaMask = clampAlphaMask(alphaMaskRaw, 80);
        const url = (wrapper.getAttribute(AETHER_URL_ATTR) || '').trim();

        // If legacy markup is present, kind might not be set; infer from known child mounts.
        const inferredKind =
            kind === 'unicornstudio' || kind === ''
                ? 'unicornstudio'
                : kind === 'video'
                    ? 'video'
                    : kind === 'image'
                        ? 'image'
                        : null;

        if (inferredKind === 'video') {
            const src = url || (wrapper.querySelector('video')?.getAttribute('src') || '').trim();
            return src ? { kind: 'video', url: src, scope } : null;
        }

        if (inferredKind === 'image') {
            const src = url || '';
            if (src) {
                const creditName = (wrapper.getAttribute(AETHER_CREDIT_NAME_ATTR) || '').trim();
                const creditUrl = (wrapper.getAttribute(AETHER_CREDIT_URL_ATTR) || '').trim();
                const creditImageUrl = (wrapper.getAttribute(AETHER_CREDIT_IMAGE_ATTR) || '').trim();
                const credit = creditName
                    ? { name: creditName, url: creditUrl || undefined, imageUrl: creditImageUrl || undefined }
                    : undefined;
                return { kind: 'image', url: src, credit, scope };
            }
            const styleBg = (wrapper as HTMLElement).style?.getPropertyValue('background-image') || '';
            const match = /url\((['"]?)([^'")]+)\1\)/i.exec(styleBg);
            if (!match?.[2]) return null;
            const creditName = (wrapper.getAttribute(AETHER_CREDIT_NAME_ATTR) || '').trim();
            const creditUrl = (wrapper.getAttribute(AETHER_CREDIT_URL_ATTR) || '').trim();
            const creditImageUrl = (wrapper.getAttribute(AETHER_CREDIT_IMAGE_ATTR) || '').trim();
            const credit = creditName
                ? { name: creditName, url: creditUrl || undefined, imageUrl: creditImageUrl || undefined }
                : undefined;
            return { kind: 'image', url: match[2], credit, scope };
        }

        if (inferredKind === 'unicornstudio') {
            const mount = wrapper.querySelector('[data-us-project]');
            const projectId = mount?.getAttribute('data-us-project') || '';
            return projectId ? { kind: 'unicornstudio', projectId, alphaMask, scope } : null;
        }

        return null;
    } catch {
        // Fallback: allow regex detection when DOM parsing fails (malformed HTML fragments).
        const marker = new RegExp(`<[^>]+\\s${AETHER_ATTR}=(['\"])unicornstudio\\1[^>]*>`, 'i').exec(source);
        if (marker) {
            const projectId = /data-us-project=(['"])([^'"]+)\\1/i.exec(source)?.[2] || '';
            const alphaMaskRaw = /data-alpha-mask=(['"])([^'"]+)\\1/i.exec(source)?.[2];
            return projectId ? { kind: 'unicornstudio', projectId, alphaMask: clampAlphaMask(alphaMaskRaw, 80) } : null;
        }
        const markerVideo = new RegExp(`<[^>]+\\s${AETHER_ATTR}=(['\"])video\\1[^>]*>`, 'i').exec(source);
        if (markerVideo) {
            const url = new RegExp(`${AETHER_URL_ATTR}=(['"])([^'"]+)\\1`, 'i').exec(source)?.[2] || '';
            return url ? { kind: 'video', url } : null;
        }
        const markerImage = new RegExp(`<[^>]+\\s${AETHER_ATTR}=(['\"])image\\1[^>]*>`, 'i').exec(source);
        if (markerImage) {
            const url = new RegExp(`${AETHER_URL_ATTR}=(['"])([^'"]+)\\1`, 'i').exec(source)?.[2] || '';
            const creditName = new RegExp(`${AETHER_CREDIT_NAME_ATTR}=(['"])([^'"]+)\\1`, 'i').exec(source)?.[2] || '';
            const creditUrl = new RegExp(`${AETHER_CREDIT_URL_ATTR}=(['"])([^'"]+)\\1`, 'i').exec(source)?.[2] || '';
            const creditImageUrl = new RegExp(`${AETHER_CREDIT_IMAGE_ATTR}=(['"])([^'"]+)\\1`, 'i').exec(source)?.[2] || '';
            const credit = creditName
                ? { name: creditName, url: creditUrl || undefined, imageUrl: creditImageUrl || undefined }
                : undefined;
            return url ? { kind: 'image', url, credit } : null;
        }
        if (/\baura-background-component\b/i.test(source)) {
            const projectId = /data-us-project=(['"])([^'"]+)\\1/i.exec(source)?.[2] || '';
            const alphaMaskRaw = /data-alpha-mask=(['"])([^'"]+)\\1/i.exec(source)?.[2];
            return projectId ? { kind: 'unicornstudio', projectId, alphaMask: clampAlphaMask(alphaMaskRaw, 80) } : null;
        }
        return null;
    }
}

export function removeBackgroundFromHtml(html: string): string {
    const source = String(html || '');
    if (!source.trim()) return source;

    const doc = new DOMParser().parseFromString(source, 'text/html');
    const root = doc.documentElement;
    const body = doc.body;
    if (!root || !body) return source;

    const nodes = Array.from(
        doc.querySelectorAll(`.${'aura-background-component'}, .${'aether-background-component'}, [${AETHER_ATTR}]`)
    );
    nodes.forEach((node) => node.parentNode?.removeChild(node));

    return preserveDoctype(source, root.outerHTML);
}

export function applyBackgroundToHtml(
    html: string,
    preset: BackgroundPreset,
    options?: { scope?: BackgroundScope }
): string {
    const source = String(html || '');
    if (!source.trim()) return source;

    const doc = new DOMParser().parseFromString(source, 'text/html');
    const root = doc.documentElement;
    const body = doc.body;
    if (!root || !body) return source;

    // Replace any existing background wrapper we know about.
    const existing = Array.from(
        doc.querySelectorAll(`.${'aura-background-component'}, .${'aether-background-component'}, [${AETHER_ATTR}]`)
    );
    existing.forEach((node) => node.parentNode?.removeChild(node));

    const scope = options?.scope ?? 'page';
    const wrapperPositionClass = scope === 'hero' ? 'absolute' : 'fixed';
    const wrapperTopInsetClass = scope === 'hero' ? 'top-0 inset-x-0 h-screen' : 'inset-0';

    if (preset.kind === 'unicornstudio') {
        const projectId = String(preset.projectId || '').trim();
        if (!projectId) return preserveDoctype(source, root.outerHTML);

        const alphaMask = clampAlphaMask(preset.alphaMask, 80);
        const wrapper = doc.createElement('div');
        wrapper.className = `aether-background-component aura-background-component ${wrapperPositionClass} ${wrapperTopInsetClass} w-full -z-10`;
        wrapper.setAttribute(AETHER_ATTR, preset.kind);
        wrapper.setAttribute(AETHER_SCOPE_ATTR, scope);
        wrapper.setAttribute('data-alpha-mask', String(alphaMask));

        const mask = `linear-gradient(to bottom, transparent, black 0%, black ${alphaMask}%, transparent)`;
        wrapper.style.setProperty('mask-image', mask);
        wrapper.style.setProperty('-webkit-mask-image', mask);

        const mount = doc.createElement('div');
        mount.className = 'absolute w-full h-full left-0 top-0 -z-10';
        mount.setAttribute('data-us-project', projectId);
        wrapper.appendChild(mount);

        const script = doc.createElement('script');
        script.type = 'text/javascript';
        script.textContent = `!function(){if(!window.UnicornStudio){window.UnicornStudio={isInitialized:!1};var i=document.createElement("script");i.src="https://cdn.jsdelivr.net/gh/hiunicornstudio/unicornstudio.js@v1.4.34/dist/unicornStudio.umd.js",i.onload=function(){window.UnicornStudio.isInitialized||(UnicornStudio.init(),window.UnicornStudio.isInitialized=!0)},(document.head||document.body).appendChild(i)}}();`;
        wrapper.appendChild(script);

        body.insertBefore(wrapper, body.firstChild);
        return preserveDoctype(source, root.outerHTML);
    }

    if (preset.kind === 'video') {
        const url = String(preset.url || '').trim();
        if (!url) return preserveDoctype(source, root.outerHTML);

        const wrapper = doc.createElement('div');
        wrapper.className = `aether-background-component ${wrapperPositionClass} ${wrapperTopInsetClass} -z-10 overflow-hidden`;
        wrapper.setAttribute(AETHER_ATTR, 'video');
        wrapper.setAttribute(AETHER_URL_ATTR, url);
        wrapper.setAttribute(AETHER_SCOPE_ATTR, scope);
        wrapper.setAttribute('aria-hidden', 'true');
        (wrapper as HTMLElement).style.setProperty('pointer-events', 'none');

        const video = doc.createElement('video');
        video.setAttribute('autoplay', '');
        video.setAttribute('muted', '');
        video.setAttribute('loop', '');
        video.setAttribute('playsinline', '');
        video.setAttribute('src', url);
        video.setAttribute('preload', 'metadata');
        video.style.setProperty('width', '100%');
        video.style.setProperty('height', '100%');
        video.style.setProperty('object-fit', 'cover');
        wrapper.appendChild(video);

        body.insertBefore(wrapper, body.firstChild);
        return preserveDoctype(source, root.outerHTML);
    }

    if (preset.kind === 'image') {
        const url = String(preset.url || '').trim();
        if (!url) return preserveDoctype(source, root.outerHTML);

        const wrapper = doc.createElement('div');
        wrapper.className = `aether-background-component ${wrapperPositionClass} ${wrapperTopInsetClass} -z-10`;
        wrapper.setAttribute(AETHER_ATTR, 'image');
        wrapper.setAttribute(AETHER_URL_ATTR, url);
        wrapper.setAttribute(AETHER_SCOPE_ATTR, scope);
        if (preset.creditName) wrapper.setAttribute(AETHER_CREDIT_NAME_ATTR, preset.creditName);
        if (preset.creditUrl) wrapper.setAttribute(AETHER_CREDIT_URL_ATTR, preset.creditUrl);
        if (preset.creditImageUrl) wrapper.setAttribute(AETHER_CREDIT_IMAGE_ATTR, preset.creditImageUrl);
        wrapper.setAttribute('aria-hidden', 'true');
        (wrapper as HTMLElement).style.setProperty('pointer-events', 'none');
        (wrapper as HTMLElement).style.setProperty('background-image', `url("${url}")`);
        (wrapper as HTMLElement).style.setProperty('background-position', 'center');
        (wrapper as HTMLElement).style.setProperty('background-repeat', 'no-repeat');
        (wrapper as HTMLElement).style.setProperty('background-size', 'cover');

        body.insertBefore(wrapper, body.firstChild);
        return preserveDoctype(source, root.outerHTML);
    }

    return preserveDoctype(source, root.outerHTML);
}
