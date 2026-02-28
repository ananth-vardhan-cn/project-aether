import { TW_COLOR_PALETTE } from './tailwindPalette';

export const DESIGN_BRIDGE_SOURCE = 'aether-studio-design-v1';

type DesignBridgeConfig = {
    bridgeSource: string;
    idAttr: string;
    selectedAttr: string;
    hoverAttr: string;
    authToken: string;
};

export function createDesignBridgeScript({
    bridgeSource,
    idAttr,
    selectedAttr,
    hoverAttr,
    authToken,
}: DesignBridgeConfig) {
    return `(() => {
    const SOURCE = ${JSON.stringify(bridgeSource)};
    const TOKEN = ${JSON.stringify(authToken)};
    const ID = ${JSON.stringify(idAttr)};
    const SEL = ${JSON.stringify(selectedAttr)};
    const HOV = ${JSON.stringify(hoverAttr)};
    const TYPO_ATTR = 'data-aether-typography';
    const TW_COLOR_PALETTE = ${JSON.stringify(TW_COLOR_PALETTE)};

    const post = (type, payload) => {
        try {
            parent.postMessage({ source: SOURCE, token: TOKEN, type, payload }, '*');
        } catch (err) {
            // noop
        }
    };

    const isSelectable = (el) =>
        el &&
        el.nodeType === 1 &&
        !['HTML', 'HEAD', 'SCRIPT', 'STYLE'].includes(el.tagName);

    let idCounter = 1;

    const clearAttr = (attr) => {
        document.querySelectorAll('[' + attr + ']').forEach((el) => el.removeAttribute(attr));
    };

    const assignIds = (root) => {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
        let node = walker.currentNode;
        while (node) {
            const el = node;
            if (isSelectable(el) && !el.getAttribute(ID)) {
                el.setAttribute(ID, 'aether-' + idCounter++);
            }
            node = walker.nextNode();
        }
    };

    const init = () => {
        document.querySelectorAll('[' + ID + ']').forEach((el) => {
            const match = String(el.getAttribute(ID) || '').match(/aether-(\\d+)/);
            if (!match) return;
            idCounter = Math.max(idCounter, (Number(match[1]) || 0) + 1);
        });
        assignIds(document.body);
        post('ready', {});
    };

    const collectAttrs = (el) => {
        const out = {};
        Array.from(el.attributes || []).forEach((attr) => {
            out[attr.name] = attr.value;
        });
        return out;
    };

    const collectTextLayers = (root) => {
        try {
            const out = [];
            const limit = 24;
            const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
            let node = walker.currentNode;
            while (node && out.length < limit) {
                const el = node;
                if (isSelectable(el) && (!el.children || el.children.length === 0)) {
                    const text = String(el.textContent || '').trim();
                    if (text) {
                        out.push({ id: el.getAttribute(ID) || '', tagName: el.tagName, text });
                    }
                }
                node = walker.nextNode();
            }
            return out;
        } catch (err) {
            return [];
        }
    };

    const buildSelectionPayload = (el) => {
        const hasChildren = Boolean(el.children && el.children.length > 0);
        return {
            id: el.getAttribute(ID) || '',
            tagName: el.tagName,
            text: hasChildren ? '' : el.textContent || '',
            hasChildElements: hasChildren,
            attrs: collectAttrs(el),
            textLayers: hasChildren ? collectTextLayers(el) : [],
        };
    };

    const scrollTo = (el) => {
        try {
            el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' });
        } catch (err) {
            // noop
        }
    };

    const select = (el) => {
        if (!isSelectable(el)) return;
        assignIds(document.body);
        clearAttr(SEL);
        el.setAttribute(SEL, 'true');
        scrollTo(el);
        post('selection', buildSelectionPayload(el));
    };

    const closestSelectable = (target) => {
        let node = target;
        while (node && node.nodeType === 1) {
            if (isSelectable(node)) return node;
            node = node.parentElement;
        }
        return null;
    };

    const findById = (id) => {
        return document.querySelector('[' + ID + '="' + CSS.escape(String(id)) + '"]');
    };

    const getSelected = () => document.querySelector('[' + SEL + '="true"]');

    const duplicate = (el) => {
        const clone = el.cloneNode(true);
        if (clone && clone.nodeType === 1) {
            clone.removeAttribute(SEL);
            clone.removeAttribute(HOV);
            clone.removeAttribute(ID);
            assignIds(clone);
        }
        el.parentNode && el.parentNode.insertBefore(clone, el.nextSibling);
        return clone;
    };

    const ensureSnippetStyle = () => {
        let style = document.querySelector('style[data-aether-snippets]');
        if (!style) {
            style = document.createElement('style');
            style.setAttribute('data-aether-snippets', 'true');
            (document.head || document.documentElement).appendChild(style);
        }
        return style;
    };

    const appendCss = (cssText, title) => {
        const style = ensureSnippetStyle();
        const marker = title ? '/* Snippet: ' + String(title) + ' */\\n' : '';
        const next = String(style.textContent || '').trim();
        const chunk = (marker + String(cssText || '')).trim();
        if (!chunk) return;
        if (next.includes(chunk)) return;
        style.textContent = (next ? next + '\\n\\n' : '') + marker + String(cssText || '') + '\\n';
    };

    const appendScript = (jsText, title) => {
        const chunk = String(jsText || '').trim();
        if (!chunk) return;
        const marker = title ? '\\n// Snippet: ' + String(title) + '\\n' : '\\n';
        const script = document.createElement('script');
        script.textContent = marker + chunk + '\\n';
        (document.body || document.documentElement).appendChild(script);
    };

    const parseElement = (html) => {
        try {
            const template = document.createElement('template');
            template.innerHTML = String(html || '').trim();
            return template.content.firstElementChild || null;
        } catch (err) {
            return null;
        }
    };

    const normalizeFontFamily = (fontFamily) => {
        const raw = String(fontFamily || '').trim();
        if (!raw) return '';
        const first = raw.split(',')[0] || '';
        return first.trim().replace(/^['"]|['"]$/g, '');
    };

    const parseNumber = (value) => {
        const text = String(value || '').trim();
        if (!text) return NaN;
        if (text === 'normal') return 0;
        const match = text.match(/(-?\\d+(?:\\.\\d+)?)/);
        if (!match) return NaN;
        return Number(match[1]);
    };

    const TRACKING_PRESETS = [
        { key: 'tighter', em: -0.05 },
        { key: 'tight', em: -0.025 },
        { key: 'default', em: 0 },
        { key: 'wide', em: 0.025 },
        { key: 'wider', em: 0.05 },
        { key: 'widest', em: 0.1 },
    ];

    const trackingKeyFromComputed = (letterSpacing, fontSizePx) => {
        const ls = String(letterSpacing || '').trim();
        if (!ls || ls === 'normal') return 'default';

        let em = 0;
        if (ls.endsWith('px')) {
            const px = parseNumber(ls);
            em = fontSizePx ? px / fontSizePx : px / 16;
        } else if (ls.endsWith('em')) {
            em = parseNumber(ls);
        } else if (ls.endsWith('rem')) {
            const rem = parseNumber(ls);
            em = fontSizePx ? (rem * 16) / fontSizePx : rem;
        } else {
            em = 0;
        }

        let best = TRACKING_PRESETS[2];
        let bestDiff = Infinity;
        for (const preset of TRACKING_PRESETS) {
            const diff = Math.abs((Number.isFinite(em) ? em : 0) - preset.em);
            if (diff < bestDiff) {
                best = preset;
                bestDiff = diff;
            }
        }
        return best.key;
    };

    const canonicalFontFamily = (family) => {
        const raw = String(family || '').trim();
        if (!raw) return '';
        const key = raw.toLowerCase();

        const map = {
            'dm sans': 'DM Sans',
            'work sans': 'Work Sans',
            'space grotesk': 'Space Grotesk',
            'pt serif': 'PT Serif',
            'pt sans': 'PT Sans',
            'geist mono': 'Geist Mono',
            'space mono': 'Space Mono',
            'instrument serif': 'Instrument Serif',
            'cormorant garamond': 'Cormorant Garamond',
            'google sans-flex': 'Google Sans Flex',
            'jakarta': 'Plus Jakarta Sans',
            'plus jakarta': 'Plus Jakarta Sans',
            'playfair': 'Playfair Display',
            'bricolage': 'Bricolage Grotesque',
        };

        return map[key] || raw;
    };

    const DISABLED_FONT_META = 'disabled-font-classes';
    const CUSTOM_FONT_META = 'aether-custom-font-family';

    const FONT_DEFS = [
        // Badger core list (plus a few extra popular fonts)
        { key: 'inter', className: 'font-inter', family: 'Inter', stack: 'sans-serif', google: 'Inter:wght@300;400;500;600;700;800;900' },
        { key: 'geist', className: 'font-geist', family: 'Geist', stack: 'sans-serif', google: 'Geist:wght@300;400;500;600;700' },
        { key: 'roboto', className: 'font-roboto', family: 'Roboto', stack: 'sans-serif', google: 'Roboto:wght@300;400;500;700;900' },
        { key: 'montserrat', className: 'font-montserrat', family: 'Montserrat', stack: 'sans-serif', google: 'Montserrat:wght@300;400;500;600;700' },
        { key: 'poppins', className: 'font-poppins', family: 'Poppins', stack: 'sans-serif', google: 'Poppins:wght@300;400;500;600;700' },
        { key: 'playfair', className: 'font-playfair', family: 'Playfair Display', stack: 'serif', google: 'Playfair+Display:wght@400;500;600;700;900' },
        { key: 'instrument-serif', className: 'font-instrument-serif', family: 'Instrument Serif', stack: 'serif', google: 'Instrument+Serif:wght@400;500;600;700' },
        { key: 'merriweather', className: 'font-merriweather', family: 'Merriweather', stack: 'serif', google: 'Merriweather:wght@300;400;700;900' },
        { key: 'bricolage', className: 'font-bricolage', family: 'Bricolage Grotesque', stack: 'sans-serif', google: 'Bricolage+Grotesque:wght@300;400;500;600;700' },
        { key: 'jakarta', className: 'font-jakarta', family: 'Plus Jakarta Sans', stack: 'sans-serif', google: 'Plus+Jakarta+Sans:wght@300;400;500;600;700;800' },
        { key: 'manrope', className: 'font-manrope', family: 'Manrope', stack: 'sans-serif', google: 'Manrope:wght@300;400;500;600;700;800' },
        { key: 'space-grotesk', className: 'font-space-grotesk', family: 'Space Grotesk', stack: 'sans-serif', google: 'Space+Grotesk:wght@300;400;500;600;700' },
        { key: 'work-sans', className: 'font-work-sans', family: 'Work Sans', stack: 'sans-serif', google: 'Work+Sans:wght@300;400;500;600;700;800' },
        { key: 'pt-serif', className: 'font-pt-serif', family: 'PT Serif', stack: 'serif', google: 'PT+Serif:wght@400;700' },
        { key: 'geist-mono', className: 'font-geist-mono', family: 'Geist Mono', stack: 'monospace', google: 'Geist+Mono:wght@300;400;500;600;700' },
        { key: 'space-mono', className: 'font-space-mono', family: 'Space Mono', stack: 'monospace', google: 'Space+Mono:wght@400;700' },
        { key: 'quicksand', className: 'font-quicksand', family: 'Quicksand', stack: 'sans-serif', google: 'Quicksand:wght@300;400;500;600;700' },
        { key: 'nunito', className: 'font-nunito', family: 'Nunito', stack: 'sans-serif', google: 'Nunito:wght@300;400;500;600;700;800' },
        { key: 'newsreader', className: 'font-newsreader', family: 'Newsreader', stack: 'serif', google: 'Newsreader:opsz,wght@6..72,400..800' },
        { key: 'google-sans-flex', className: 'font-google-sans-flex', family: 'Google Sans Flex', stack: 'sans-serif', google: 'Google+Sans+Flex:wght@400;500;600;700' },
        { key: 'oswald', className: 'font-oswald', family: 'Oswald', stack: 'sans-serif', google: 'Oswald:wght@300;400;500;600;700' },
        { key: 'dm-sans', className: 'font-dm-sans', family: 'DM Sans', stack: 'sans-serif', google: 'DM+Sans:wght@300;400;500;600;700' },
        { key: 'cormorant-garamond', className: 'font-cormorant', family: 'Cormorant Garamond', stack: 'serif', google: 'Cormorant+Garamond:wght@300;400;500;600;700' },
        // Extra popular fonts (non-Badger, but requested)
        { key: 'open-sans', className: 'font-open-sans', family: 'Open Sans', stack: 'sans-serif', google: 'Open+Sans:wght@300;400;500;600;700;800' },
        { key: 'lato', className: 'font-lato', family: 'Lato', stack: 'sans-serif', google: 'Lato:wght@300;400;700;900' },
        { key: 'source-sans-3', className: 'font-source-sans-3', family: 'Source Sans 3', stack: 'sans-serif', google: 'Source+Sans+3:wght@300;400;500;600;700;800' },
        { key: 'raleway', className: 'font-raleway', family: 'Raleway', stack: 'sans-serif', google: 'Raleway:wght@300;400;500;600;700;800' },
        { key: 'rubik', className: 'font-rubik', family: 'Rubik', stack: 'sans-serif', google: 'Rubik:wght@300;400;500;600;700;800' },
        { key: 'ubuntu', className: 'font-ubuntu', family: 'Ubuntu', stack: 'sans-serif', google: 'Ubuntu:wght@300;400;500;700' },
    ];

    const FONT_BY_KEY = new Map(FONT_DEFS.map((d) => [d.key, d]));
    const FONT_KEY_BY_FAMILY = new Map(FONT_DEFS.map((d) => [d.family.toLowerCase(), d.key]));

    const ensureMeta = (name) => {
        let meta = document.querySelector('meta[name="' + name + '"]');
        if (!meta) {
            meta = document.createElement('meta');
            meta.setAttribute('name', name);
            (document.head || document.documentElement).appendChild(meta);
        }
        return meta;
    };

    const getDisabledFontClasses = () => {
        const meta = document.querySelector('meta[name="' + DISABLED_FONT_META + '"]');
        const content = meta && meta.getAttribute('content') ? String(meta.getAttribute('content')) : '';
        return new Set(
            content
                .split(',')
                .map((c) => c.trim())
                .filter(Boolean)
        );
    };

    const setDisabledFontClasses = (disabled) => {
        const meta = ensureMeta(DISABLED_FONT_META);
        meta.setAttribute('content', Array.from(disabled).sort().join(','));
    };

    const enableFontClasses = (classNames) => {
        const list = Array.isArray(classNames) ? classNames : Array.from(classNames || []);
        const disabled = getDisabledFontClasses();
        let changed = false;
        list.forEach((className) => {
            const cls = String(className || '').trim();
            if (!cls) return;
            if (!disabled.has(cls)) return;
            disabled.delete(cls);
            changed = true;
        });
        if (changed) setDisabledFontClasses(disabled);
    };

    const googleUrlForParam = (param) => {
        const safe = String(param || '').trim();
        if (!safe) return '';
        return 'https://fonts.googleapis.com/css2?family=' + safe + '&display=swap';
    };

    const ensureTypographyUtilitiesStyle = () => {
        let style = document.querySelector('style[data-aether-typography-utilities]');
        if (!style) {
            style = document.createElement('style');
            style.setAttribute('data-aether-typography-utilities', 'true');
            (document.head || document.documentElement).appendChild(style);
        }
        style.textContent = [
            '.font-light{font-weight:300!important;}',
            '.font-normal{font-weight:400!important;}',
            '.font-medium{font-weight:500!important;}',
            '.font-semibold{font-weight:600!important;}',
            '.font-bold{font-weight:700!important;}',
            '.italic{font-style:italic!important;}',
            '.tracking-tighter{letter-spacing:-0.05em!important;}',
            '.tracking-tight{letter-spacing:-0.025em!important;}',
            '.tracking-normal{letter-spacing:0em!important;}',
            '.tracking-wide{letter-spacing:0.025em!important;}',
            '.tracking-wider{letter-spacing:0.05em!important;}',
            '.tracking-widest{letter-spacing:0.1em!important;}',
        ].join('');
    };

    const ensureFontResources = () => {
        const head = document.head || document.documentElement;
        if (!head) return;

        const disabled = getDisabledFontClasses();

        for (const def of FONT_DEFS) {
            const linkId = 'all-fonts-link-' + def.className;
            const styleId = 'all-fonts-style-' + def.className;

            if (disabled.has(def.className)) {
                const existingLink = document.getElementById(linkId);
                if (existingLink) existingLink.remove();
                const existingStyle = document.getElementById(styleId);
                if (existingStyle) existingStyle.remove();
                continue;
            }

            if (!document.getElementById(linkId)) {
                const link = document.createElement('link');
                link.id = linkId;
                link.rel = 'stylesheet';
                link.href = googleUrlForParam(def.google);
                head.appendChild(link);
            }

            if (!document.getElementById(styleId)) {
                const style = document.createElement('style');
                style.id = styleId;
                const escapedFamily = def.family.replace(/'/g, "\\\\'");
                const fallback =
                    def.stack === 'serif'
                        ? 'serif'
                        : def.stack === 'monospace'
                            ? 'monospace'
                            : 'sans-serif';
                style.textContent =
                    '.' + def.className + " { font-family: '" + escapedFamily + "', " + fallback + ' !important; }';
                head.appendChild(style);
            }
        }

        const customFamily = (() => {
            const meta = document.querySelector('meta[name="' + CUSTOM_FONT_META + '"]');
            return meta && meta.getAttribute('content') ? String(meta.getAttribute('content')).trim() : '';
        })();

        const customClass = 'font-custom';
        const customLinkId = 'all-fonts-link-' + customClass;
        const customStyleId = 'all-fonts-style-' + customClass;

        if (customFamily && !disabled.has(customClass)) {
            if (!document.getElementById(customLinkId)) {
                const link = document.createElement('link');
                link.id = customLinkId;
                link.rel = 'stylesheet';
                const familyParam = customFamily.replace(/\\s+/g, '+');
                link.href = googleUrlForParam(familyParam + ':wght@300;400;500;600;700');
                head.appendChild(link);
            }
            const escapedFamily = customFamily.replace(/'/g, "\\\\'");
            if (!document.getElementById(customStyleId)) {
                const style = document.createElement('style');
                style.id = customStyleId;
                style.textContent = '.' + customClass + " { font-family: '" + escapedFamily + "', sans-serif !important; }";
                head.appendChild(style);
            }
        } else {
            const existingLink = document.getElementById(customLinkId);
            if (existingLink) existingLink.remove();
            const existingStyle = document.getElementById(customStyleId);
            if (existingStyle) existingStyle.remove();
        }
    };

    const FONT_CLASS_BY_WEIGHT = {
        300: 'font-light',
        400: 'font-normal',
        500: 'font-medium',
        600: 'font-semibold',
        700: 'font-bold',
    };

    const TRACKING_CLASS_BY_KEY = {
        tighter: 'tracking-tighter',
        tight: 'tracking-tight',
        default: 'tracking-normal',
        wide: 'tracking-wide',
        wider: 'tracking-wider',
        widest: 'tracking-widest',
    };

    const KNOWN_FONT_CLASSES = new Set(FONT_DEFS.map((d) => d.className).concat(['font-custom']));
    const KNOWN_WEIGHT_CLASSES = new Set(Object.values(FONT_CLASS_BY_WEIGHT));
    const KNOWN_TRACKING_CLASSES = new Set(Object.values(TRACKING_CLASS_BY_KEY));

    const isArbitraryFontClass = (className) => {
        const cn = String(className || '').trim();
        return cn.startsWith('font-[') && cn.endsWith(']') && cn.length > 7;
    };

    const isFontFamilyClassName = (className) => {
        const cn = String(className || '').trim();
        if (!cn) return false;
        if (KNOWN_WEIGHT_CLASSES.has(cn)) return false;
        if (cn === 'italic') return false;
        if (KNOWN_TRACKING_CLASSES.has(cn)) return false;
        if (KNOWN_FONT_CLASSES.has(cn)) return true;
        if (cn === 'font-sans' || cn === 'font-serif' || cn === 'font-mono') return true;
        if (isArbitraryFontClass(cn)) return true;
        return false;
    };

    const labelForFontClass = (className) => {
        const cn = String(className || '').trim();
        if (!cn) return '';
        if (cn === 'font-sans') return 'Sans';
        if (cn === 'font-serif') return 'Serif';
        if (cn === 'font-mono') return 'Mono';
        if (cn === 'font-custom') return 'Custom';

        if (KNOWN_FONT_CLASSES.has(cn)) {
            const def = FONT_DEFS.find((d) => d.className === cn);
            return def ? def.family : cn;
        }

        if (isArbitraryFontClass(cn)) {
            const inner = cn.slice(6, -1);
            return inner.replace(/_/g, ' ');
        }

        const raw = cn.startsWith('font-') ? cn.slice(5) : cn;
        return raw
            .split('-')
            .filter(Boolean)
            .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
            .join(' ');
    };

    const normalizeWeight = (rawWeight) => {
        const w = Number.parseInt(String(rawWeight || '400'), 10);
        if (!Number.isFinite(w)) return 400;
        if (w <= 350) return 300;
        if (w <= 450) return 400;
        if (w <= 550) return 500;
        if (w <= 650) return 600;
        return 700;
    };

    const normalizeTrackingKey = (key) => {
        const k = String(key || '').trim();
        return TRACKING_CLASS_BY_KEY[k] ? k : 'default';
    };

    const fontClassFromFamily = (family) => {
        const canonical = canonicalFontFamily(family);
        const key = FONT_KEY_BY_FAMILY.get(String(canonical || '').toLowerCase());
        if (!key) return 'font-custom';
        const def = FONT_BY_KEY.get(key);
        return def ? def.className : 'font-custom';
    };

    const applyTypographyClasses = (el, next) => {
        if (!el || !isSelectable(el)) return;

        const desiredFamily = canonicalFontFamily(next.family);
        const fontClass = fontClassFromFamily(desiredFamily);
        const weightValue = normalizeWeight(next.weight);
        const trackingKey = normalizeTrackingKey(next.tracking);
        const italic = Boolean(next.italic);

        const weightClass = FONT_CLASS_BY_WEIGHT[weightValue] || 'font-normal';
        const trackingClass = TRACKING_CLASS_BY_KEY[trackingKey] || 'tracking-normal';

        Array.from(el.classList || []).forEach((cn) => {
            if (KNOWN_FONT_CLASSES.has(cn)) el.classList.remove(cn);
            if (KNOWN_WEIGHT_CLASSES.has(cn)) el.classList.remove(cn);
            if (KNOWN_TRACKING_CLASSES.has(cn)) el.classList.remove(cn);
            if (cn === 'italic') el.classList.remove(cn);
        });

        el.classList.add(fontClass);
        el.classList.add(weightClass);
        el.classList.add(trackingClass);
        if (italic) el.classList.add('italic');

        if (fontClass === 'font-custom') {
            const meta = ensureMeta(CUSTOM_FONT_META);
            meta.setAttribute('content', desiredFamily || '');
        }
    };

    const styleKeyFromComputed = (computed) => {
        const family = canonicalFontFamily(normalizeFontFamily(computed.fontFamily) || 'Unknown');
        const sizePx = parseNumber(computed.fontSize);
        const roundedSize = Number.isFinite(sizePx) ? Math.round(sizePx) : 0;
        const weight = normalizeWeight(computed.fontWeight);
        const fontStyle = String(computed.fontStyle || 'normal');
        const italic = fontStyle === 'italic' || fontStyle === 'oblique';
        const trackingKey = trackingKeyFromComputed(computed.letterSpacing, Number.isFinite(roundedSize) && roundedSize > 0 ? roundedSize : 16);
        return [family, roundedSize, weight, italic ? 'italic' : 'normal', trackingKey].join('::');
    };

    const getFontsReport = () => {
        ensureTypographyUtilitiesStyle();
        ensureFontResources();

        const disabled = getDisabledFontClasses();
        const importedFonts = new Set(
            FONT_DEFS.filter((d) => !disabled.has(d.className)).map((d) => d.family)
        );

        const customFamily = (() => {
            const meta = document.querySelector('meta[name="' + CUSTOM_FONT_META + '"]');
            return meta && meta.getAttribute('content') ? String(meta.getAttribute('content')).trim() : '';
        })();
        if (customFamily && !disabled.has('font-custom')) importedFonts.add(customFamily);

        const familyCounts = new Map();
        const styleCounts = new Map();
        const styleDetails = new Map();
        const detectedFontClassCounts = new Map();
        const detectedFontClassSamples = new Map();

        try {
            assignIds(document.body);
            const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT);
            let node = walker.currentNode;
            let safety = 0;
            const LIMIT = 2500;
            while (node && safety < LIMIT) {
                safety += 1;
                const el = node;
                if (isSelectable(el)) {
                    const computed = window.getComputedStyle(el);

                    try {
                        const classes = Array.from(el.classList || []);
                        classes.forEach((cn) => {
                            if (!isFontFamilyClassName(cn)) return;
                            detectedFontClassCounts.set(cn, (detectedFontClassCounts.get(cn) || 0) + 1);
                            if (!detectedFontClassSamples.has(cn)) {
                                const sizePx = parseNumber(computed.fontSize);
                                const roundedSizePx = Number.isFinite(sizePx) ? Math.round(sizePx) : 16;
                                const trackingKey = trackingKeyFromComputed(computed.letterSpacing, roundedSizePx || 16);
                                detectedFontClassSamples.set(cn, {
                                    weight: normalizeWeight(computed.fontWeight),
                                    italic: String(computed.fontStyle || '') === 'italic' || String(computed.fontStyle || '') === 'oblique',
                                    trackingKey,
                                });
                            }
                        });
                    } catch (err) {
                        // noop
                    }

                    const family = canonicalFontFamily(normalizeFontFamily(computed.fontFamily));
                    const sizePx = parseNumber(computed.fontSize);
                    const roundedSizePx = Number.isFinite(sizePx) ? Math.round(sizePx) : 0;
                    const weight = normalizeWeight(computed.fontWeight);
                    const fontStyle = String(computed.fontStyle || 'normal');
                    const letterSpacing = String(computed.letterSpacing || 'normal');
                    const trackingKey = trackingKeyFromComputed(letterSpacing, Number.isFinite(roundedSizePx) ? roundedSizePx : 16);
                    const familyKey = family || 'Unknown';
                    familyCounts.set(familyKey, (familyCounts.get(familyKey) || 0) + 1);
                    const styleKey = styleKeyFromComputed(computed);
                    styleCounts.set(styleKey, (styleCounts.get(styleKey) || 0) + 1);
                    if (!styleDetails.has(styleKey)) {
                        styleDetails.set(styleKey, {
                            family: familyKey,
                            sizePx: roundedSizePx,
                            weight,
                            italic: fontStyle === 'italic' || fontStyle === 'oblique',
                            letterSpacing,
                            trackingKey,
                        });
                    }
                }
                node = walker.nextNode();
            }
        } catch (err) {
            // noop
        }

        const usedFonts = Array.from(familyCounts.entries())
            .map(([family, count]) => ({ family, count }))
            .sort((a, b) => b.count - a.count || a.family.localeCompare(b.family));

        const styles = Array.from(styleCounts.entries())
            .map(([key, count]) => ({ key, count, ...(styleDetails.get(key) || {}) }))
            .filter((s) => s.family)
            .sort((a, b) => (b.sizePx || 0) - (a.sizePx || 0) || b.count - a.count);

        const bodyStyle = (() => {
            try {
                const body = document.body;
                if (!body) return null;
                const computed = window.getComputedStyle(body);
                const sizePx = parseNumber(computed.fontSize);
                return {
                    family: normalizeFontFamily(computed.fontFamily) || 'Inter',
                    weight: Number.parseInt(String(computed.fontWeight || '400'), 10) || 400,
                    tracking: trackingKeyFromComputed(computed.letterSpacing, Number.isFinite(sizePx) ? sizePx : 16),
                };
            } catch (err) {
                return null;
            }
        })();

        const headingStyle = (() => {
            try {
                const excluded = new Set(['CODE', 'PRE', 'KBD', 'SAMP']);
                let heading = null;
                const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT);
                let node = walker.currentNode;
                let safety = 0;
                const LIMIT = 1200;
                while (node && safety < LIMIT) {
                    safety += 1;
                    const el = node;
                    if (isSelectable(el) && !excluded.has(el.tagName)) {
                        const computed = window.getComputedStyle(el);
                        const sizePx = parseNumber(computed.fontSize);
                        if (Number.isFinite(sizePx) && sizePx > 20) {
                            heading = el;
                            break;
                        }
                    }
                    node = walker.nextNode();
                }
                if (!heading) heading = document.body;
                if (!heading) return null;
                const computed = window.getComputedStyle(heading);
                const sizePx = parseNumber(computed.fontSize);
                return {
                    family: normalizeFontFamily(computed.fontFamily) || 'Inter',
                    weight: Number.parseInt(String(computed.fontWeight || '600'), 10) || 600,
                    tracking: trackingKeyFromComputed(computed.letterSpacing, Number.isFinite(sizePx) ? sizePx : 24),
                };
            } catch (err) {
                return null;
            }
        })();

        return {
            importedFonts: Array.from(importedFonts).sort((a, b) => a.localeCompare(b)),
            usedFonts,
            styles,
            detectedFonts: Array.from(detectedFontClassCounts.entries())
                .map(([className, count]) => ({
                    className,
                    label: labelForFontClass(className),
                    count,
                    ...(detectedFontClassSamples.get(className) || {}),
                }))
                .sort((a, b) => b.count - a.count || String(a.className).localeCompare(String(b.className))),
            current: {
                headings: headingStyle,
                body: bodyStyle,
            },
        };
    };

    const removeUnusedFonts = () => {
        const usedFontClasses = new Set(['font-inter']);
        try {
            FONT_DEFS.forEach((def) => {
                if (document.getElementsByClassName(def.className).length > 0) usedFontClasses.add(def.className);
            });
            if (document.getElementsByClassName('font-custom').length > 0) usedFontClasses.add('font-custom');
        } catch (err) {
            // noop
        }

        const disabled = new Set();
        FONT_DEFS.forEach((def) => {
            if (!usedFontClasses.has(def.className)) disabled.add(def.className);
        });
        if (!usedFontClasses.has('font-custom')) disabled.add('font-custom');

        setDisabledFontClasses(disabled);
        ensureFontResources();
    };

    const applyTypography = (payload) => {
        const headings = payload && payload.headings ? payload.headings : {};
        const body = payload && payload.body ? payload.body : {};

        const headingFamily = canonicalFontFamily(headings.family);
        const bodyFamily = canonicalFontFamily(body.family);
        const headingWeight = normalizeWeight(headings.weight || 600);
        const bodyWeight = normalizeWeight(body.weight || 400);
        const headingTrackingKey = String(headings.tracking || 'tight');
        const bodyTrackingKey = String(body.tracking || 'default');

        const headingFontClass = fontClassFromFamily(headingFamily);
        const bodyFontClass = fontClassFromFamily(bodyFamily);
        const enabled = new Set([headingFontClass, bodyFontClass]);
        enableFontClasses(enabled);
        if (headingFontClass === 'font-custom' || bodyFontClass === 'font-custom') {
            const meta = ensureMeta(CUSTOM_FONT_META);
            meta.setAttribute('content', headingFontClass === 'font-custom' ? (headingFamily || '') : (bodyFamily || ''));
        }

        try {
            const excluded = new Set(['CODE', 'PRE', 'KBD', 'SAMP']);
            const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT);
            let node = walker.currentNode;
            let safety = 0;
            const LIMIT = 2500;
            while (node && safety < LIMIT) {
                safety += 1;
                const el = node;
                if (isSelectable(el) && !excluded.has(el.tagName)) {
                    const computed = window.getComputedStyle(el);
                    const sizePx = parseNumber(computed.fontSize);
                    if (Number.isFinite(sizePx) && sizePx > 0) {
                        const isHeading = sizePx > 20;
                        applyTypographyClasses(el, {
                            family: isHeading ? headingFamily : bodyFamily,
                            weight: isHeading ? headingWeight : bodyWeight,
                            tracking: isHeading ? headingTrackingKey : bodyTrackingKey,
                            italic: false,
                        });
                    }
                }
                node = walker.nextNode();
            }
        } catch (err) {
            // noop
        }
        ensureTypographyUtilitiesStyle();
        ensureFontResources();
    };

    const applyDetectedFontStyle = (payload) => {
        const targetKey = String(payload && (payload.key || payload.styleKey) || '').trim();
        if (!targetKey) return;

        const nextWeight = payload.weight == null ? null : normalizeWeight(payload.weight);
        const nextTracking = payload.tracking == null ? null : String(payload.tracking);
        const nextItalic = payload.italic == null ? null : Boolean(payload.italic);

        const enabled = new Set();

        try {
            const excluded = new Set(['CODE', 'PRE', 'KBD', 'SAMP']);
            const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT);
            let node = walker.currentNode;
            let safety = 0;
            const LIMIT = 2500;
            while (node && safety < LIMIT) {
                safety += 1;
                const el = node;
                if (isSelectable(el) && !excluded.has(el.tagName)) {
                    const computed = window.getComputedStyle(el);
                    const key = styleKeyFromComputed(computed);
                    if (key === targetKey) {
                        const family = canonicalFontFamily(normalizeFontFamily(computed.fontFamily));
                        enabled.add(fontClassFromFamily(family));
                        const weight = nextWeight == null ? normalizeWeight(computed.fontWeight) : nextWeight;
                        const tracking = nextTracking == null ? trackingKeyFromComputed(computed.letterSpacing, parseNumber(computed.fontSize) || 16) : nextTracking;
                        const italic = nextItalic == null ? (String(computed.fontStyle || '') === 'italic' || String(computed.fontStyle || '') === 'oblique') : nextItalic;
                        applyTypographyClasses(el, { family, weight, tracking, italic });
                    }
                }
                node = walker.nextNode();
            }
        } catch (err) {
            // noop
        }

        enableFontClasses(enabled);
        ensureTypographyUtilitiesStyle();
        ensureFontResources();
    };

    const disableFont = (payload) => {
        const rawFamily = payload && payload.family != null ? String(payload.family) : '';
        const rawClass = payload && payload.className != null ? String(payload.className) : '';

        let className = rawClass.trim();
        if (!className && rawFamily) {
            const family = canonicalFontFamily(rawFamily);
            className = fontClassFromFamily(family);
            if (className === 'font-custom') {
                const meta = ensureMeta(CUSTOM_FONT_META);
                meta.setAttribute('content', family || '');
            }
        }

        if (!className) return;
        if (className === 'font-inter') return;

        try {
            const nodes = document.getElementsByClassName(className);
            const toUpdate = [];
            for (let i = 0; i < nodes.length; i += 1) {
                const el = nodes[i];
                if (el && el.nodeType === 1) toUpdate.push(el);
            }
            toUpdate.forEach((node) => {
                const el = node;
                Array.from(el.classList || []).forEach((cn) => {
                    if (KNOWN_FONT_CLASSES.has(cn)) el.classList.remove(cn);
                });
                el.classList.add('font-inter');
            });
        } catch (err) {
            // noop
        }

        const disabled = getDisabledFontClasses();
        disabled.add(className);
        disabled.delete('font-inter');
        setDisabledFontClasses(disabled);

        ensureTypographyUtilitiesStyle();
        ensureFontResources();
    };

    const setFontClassFamily = (payload) => {
        const fromClass = String(payload && (payload.fromClass || payload.className) || '').trim();
        const toClass = String(payload && (payload.toClass || payload.nextClass) || '').trim();
        const customFamily = payload && payload.customFamily != null ? String(payload.customFamily).trim() : '';

        if (!fromClass || !toClass) return;
        if (!isFontFamilyClassName(fromClass) || !isFontFamilyClassName(toClass)) return;

        if (toClass === 'font-custom') {
            const meta = ensureMeta(CUSTOM_FONT_META);
            meta.setAttribute('content', customFamily || '');
        }

        try {
            const nodes = document.getElementsByClassName(fromClass);
            const toUpdate = [];
            for (let i = 0; i < nodes.length; i += 1) {
                const el = nodes[i];
                if (el && el.nodeType === 1) toUpdate.push(el);
            }
            toUpdate.forEach((node) => {
                const el = node;
                if (el.classList.contains(fromClass)) el.classList.remove(fromClass);
                el.classList.add(toClass);
            });
        } catch (err) {
            // noop
        }

        enableFontClasses([toClass]);
        ensureTypographyUtilitiesStyle();
        ensureFontResources();
    };

    const setFontClassStyle = (payload) => {
        const fontClass = String(payload && payload.className || '').trim();
        if (!fontClass || !isFontFamilyClassName(fontClass)) return;

        const nextWeight = payload.weight == null ? null : normalizeWeight(payload.weight);
        const nextTrackingKey = payload.tracking == null ? null : normalizeTrackingKey(payload.tracking);
        const nextItalic = payload.italic == null ? null : Boolean(payload.italic);

        try {
            const nodes = document.getElementsByClassName(fontClass);
            const toUpdate = [];
            for (let i = 0; i < nodes.length; i += 1) {
                const el = nodes[i];
                if (el && el.nodeType === 1) toUpdate.push(el);
            }
            toUpdate.forEach((node) => {
                const el = node;

                Array.from(el.classList || []).forEach((cn) => {
                    if (KNOWN_WEIGHT_CLASSES.has(cn)) el.classList.remove(cn);
                    if (KNOWN_TRACKING_CLASSES.has(cn)) el.classList.remove(cn);
                    if (cn === 'italic') el.classList.remove(cn);
                });

                if (nextWeight != null) {
                    el.classList.add(FONT_CLASS_BY_WEIGHT[nextWeight] || 'font-normal');
                }
                if (nextTrackingKey != null) {
                    el.classList.add(TRACKING_CLASS_BY_KEY[nextTrackingKey] || 'tracking-normal');
                }
                if (nextItalic != null && nextItalic) el.classList.add('italic');
            });
        } catch (err) {
            // noop
        }

        ensureTypographyUtilitiesStyle();
        ensureFontResources();
    };

    const HIGHLIGHT_ATTR = 'data-aether-class-highlight';
    const ensureHighlightStyle = () => {
        let style = document.querySelector('style[data-aether-class-highlight-style]');
        if (!style) {
            style = document.createElement('style');
            style.setAttribute('data-aether-class-highlight-style', 'true');
            (document.head || document.documentElement).appendChild(style);
        }
        style.textContent = [
            '[' + HIGHLIGHT_ATTR + '="true"]{',
            'outline:2px solid rgba(190,242,100,0.55)!important;',
            'outline-offset:2px!important;',
            '}',
        ].join('');
    };

    const setClassHighlight = (payload) => {
        const className = String(payload && payload.className || '').trim();
        const enabled = Boolean(payload && payload.enabled);
        if (!className || !isFontFamilyClassName(className)) return;

        try {
            document.querySelectorAll('[' + HIGHLIGHT_ATTR + ']').forEach((node) => node.removeAttribute(HIGHLIGHT_ATTR));
        } catch (err) {
            // noop
        }

        if (!enabled) return;

        ensureHighlightStyle();
        try {
            const nodes = document.getElementsByClassName(className);
            for (let i = 0; i < nodes.length; i += 1) {
                const el = nodes[i];
                if (el && el.nodeType === 1) el.setAttribute(HIGHLIGHT_ATTR, 'true');
            }
        } catch (err) {
            // noop
        }
    };

    const normalizeColor = (value) => {
        const v = String(value || '').trim();
        if (!v) return '';
        if (v === 'transparent') return '';
        if (v === 'rgba(0, 0, 0, 0)') return '';
        return v;
    };

    const parseRgba = (value) => {
        try {
            const v = String(value || '').trim();
            if (!v) return null;
            if (v === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
            const rgb = v.match(/^rgb\\(\\s*(\\d+)\\s*,\\s*(\\d+)\\s*,\\s*(\\d+)\\s*\\)$/i);
            if (rgb) {
                return { r: Number(rgb[1]), g: Number(rgb[2]), b: Number(rgb[3]), a: 1 };
            }
            const rgba = v.match(/^rgba\\(\\s*(\\d+)\\s*,\\s*(\\d+)\\s*,\\s*(\\d+)\\s*,\\s*([0-9.]+)\\s*\\)$/i);
            if (rgba) {
                return { r: Number(rgba[1]), g: Number(rgba[2]), b: Number(rgba[3]), a: Number(rgba[4]) };
            }
            const spaceRgb = v.match(/^rgb\\(\\s*(\\d+)\\s+(\\d+)\\s+(\\d+)(?:\\s*\\/\\s*([0-9.]+))?\\s*\\)$/i);
            if (spaceRgb) {
                return {
                    r: Number(spaceRgb[1]),
                    g: Number(spaceRgb[2]),
                    b: Number(spaceRgb[3]),
                    a: spaceRgb[4] != null ? Number(spaceRgb[4]) : 1,
                };
            }
            const spaceRgba = v.match(/^rgba\\(\\s*(\\d+)\\s+(\\d+)\\s+(\\d+)(?:\\s*\\/\\s*([0-9.]+))?\\s*\\)$/i);
            if (spaceRgba) {
                return {
                    r: Number(spaceRgba[1]),
                    g: Number(spaceRgba[2]),
                    b: Number(spaceRgba[3]),
                    a: spaceRgba[4] != null ? Number(spaceRgba[4]) : 1,
                };
            }
            const hex = v.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
            if (hex) {
                const raw = hex[1];
                const expanded = raw.length === 3 ? raw.split('').map((ch) => ch + ch).join('') : raw;
                const n = Number.parseInt(expanded, 16);
                const r = (n >> 16) & 255;
                const g = (n >> 8) & 255;
                const b = n & 255;
                return { r, g, b, a: 1 };
            }
            return null;
        } catch (err) {
            return null;
        }
    };

    const hexToRgb = (hex) => {
        const v = String(hex || '').trim();
        const m = v.match(/^#([0-9a-f]{6})$/i);
        if (!m) return null;
        const n = Number.parseInt(m[1], 16);
        return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
    };

    const buildTailwindPaletteList = () => {
        const list = [];
        try {
            Object.keys(TW_COLOR_PALETTE || {}).forEach((base) => {
                const entry = TW_COLOR_PALETTE[base];
                if (!entry) return;
                if (typeof entry === 'string') {
                    const rgb = hexToRgb(entry);
                    if (!rgb) return;
                    list.push({ base, shade: '', r: rgb.r, g: rgb.g, b: rgb.b });
                    return;
                }
                Object.keys(entry).forEach((shade) => {
                    const rgb = hexToRgb(entry[shade]);
                    if (!rgb) return;
                    list.push({ base, shade: String(shade), r: rgb.r, g: rgb.g, b: rgb.b });
                });
            });
        } catch (err) {
            // noop
        }
        return list;
    };

    const TW_PALETTE_LIST = buildTailwindPaletteList();

    const nearestTailwindToken = (rgba) => {
        if (!rgba) return null;
        const r = Number(rgba.r);
        const g = Number(rgba.g);
        const b = Number(rgba.b);
        if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) return null;

        let best = null;
        let bestDist = Number.POSITIVE_INFINITY;
        for (let i = 0; i < TW_PALETTE_LIST.length; i += 1) {
            const c = TW_PALETTE_LIST[i];
            const dr = r - c.r;
            const dg = g - c.g;
            const db = b - c.b;
            const dist = dr * dr + dg * dg + db * db;
            if (dist < bestDist) {
                bestDist = dist;
                best = { base: c.base, shade: c.shade };
            }
        }
        return best;
    };

    const alphaToOpacity = (alpha) => {
        const a = Number(alpha);
        if (!Number.isFinite(a)) return '';
        if (a <= 0) return '';
        if (a >= 0.995) return '';
        const pct = Math.max(1, Math.min(99, Math.round(a * 100)));
        const snapped = Math.max(1, Math.min(99, Math.round(pct / 5) * 5));
        return String(snapped);
    };

    const isStandardTailwindBase = (base) => {
        const b = String(base || '').trim();
        if (!b) return false;
        if (b === 'black' || b === 'white') return true;
        const entry = TW_COLOR_PALETTE && TW_COLOR_PALETTE[b];
        return Boolean(entry && typeof entry === 'object');
    };

    const hasInlineColorStyles = (el) => {
        try {
            const style = el && el.style;
            if (!style) return false;
            const kebabToCamel = (prop) => String(prop || '').replace(/-([a-z])/g, (m, ch) => String(ch || '').toUpperCase());
            const props = [
                'color',
                'background-color',
                'border-color',
                'border-top-color',
                'outline-color',
                'text-decoration-color',
                'fill',
                'stroke',
            ];
            for (let i = 0; i < props.length; i += 1) {
                const prop = props[i];
                const camel = kebabToCamel(prop);
                const v = String(style.getPropertyValue(prop) || style[camel] || '').trim();
                if (v) return true;
            }
            return false;
        } catch (err) {
            return false;
        }
    };

    const removeBaseColorClasses = (el, util) => {
        try {
            const classes = Array.from(el.classList || []);
            classes.forEach((cn) => {
                const parsed = parseColorClassToken(cn);
                if (!parsed) return;
                if (parsed.util !== util) return;
                if (!Array.isArray(parsed.parts) || parsed.parts.length !== 1) return;
                el.classList.remove(cn);
            });
        } catch (err) {
            // noop
        }
    };

    const applyInlineColorAsTailwind = (el, inlineProp, util, computedProp) => {
        try {
            const style = el && el.style;
            if (!style) return false;
            const camel = String(inlineProp || '').replace(/-([a-z])/g, (m, ch) => String(ch || '').toUpperCase());
            const existing = String(style.getPropertyValue(inlineProp) || style[camel] || '').trim();
            if (!existing) return false;

            const computed = window.getComputedStyle(el);
            const computedValue = normalizeColor(String(computed && computed[computedProp] || '').trim());
            const rgba = parseRgba(computedValue);
            if (!rgba) return false;
            if (Number(rgba.a) <= 0) {
                style.removeProperty(inlineProp);
                return true;
            }

            const nearest = nearestTailwindToken(rgba);
            if (!nearest || !nearest.base) return false;

            const opacity = alphaToOpacity(rgba.a);
            const token = nearest.base + (nearest.shade ? '-' + nearest.shade : '') + (opacity ? '/' + opacity : '');
            const className = util + '-' + token;

            removeBaseColorClasses(el, util);
            el.classList.add(className);
            style.removeProperty(inlineProp);
            return true;
        } catch (err) {
            return false;
        }
    };

    const convertInlineColorsToTailwind = () => {
        let converted = 0;
        let touched = 0;
        try {
            assignIds(document.body);
            const excluded = new Set(['SCRIPT', 'STYLE']);
            const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT);
            let node = walker.currentNode;
            let safety = 0;
            const LIMIT = 2500;
            while (node && safety < LIMIT) {
                safety += 1;
                const el = node;
                if (isSelectable(el) && !excluded.has(el.tagName) && hasInlineColorStyles(el)) {
                    touched += 1;
                    let did = false;
                    did = applyInlineColorAsTailwind(el, 'color', 'text', 'color') || did;
                    did = applyInlineColorAsTailwind(el, 'background-color', 'bg', 'backgroundColor') || did;
                    did = applyInlineColorAsTailwind(el, 'border-color', 'border', 'borderTopColor') || did;
                    did = applyInlineColorAsTailwind(el, 'border-top-color', 'border', 'borderTopColor') || did;
                    did = applyInlineColorAsTailwind(el, 'outline-color', 'outline', 'outlineColor') || did;
                    did = applyInlineColorAsTailwind(el, 'text-decoration-color', 'decoration', 'textDecorationColor') || did;
                    did = applyInlineColorAsTailwind(el, 'fill', 'fill', 'fill') || did;
                    did = applyInlineColorAsTailwind(el, 'stroke', 'stroke', 'stroke') || did;
                    if (did) converted += 1;
                }
                node = walker.nextNode();
            }
        } catch (err) {
            // noop
        }
        return { touched, converted };
    };

    const standardizeNonTokenColorClasses = () => {
        const computedCache = new WeakMap();

        const getComputed = (el) => {
            if (!el) return null;
            if (computedCache.has(el)) return computedCache.get(el);
            const c = window.getComputedStyle(el);
            computedCache.set(el, c);
            return c;
        };

        const readGradientStop = (computed, util) => {
            if (!computed) return '';
            if (util === 'from') return String(computed.getPropertyValue('--tw-gradient-from') || '').trim();
            if (util === 'via') return String(computed.getPropertyValue('--tw-gradient-via') || '').trim();
            if (util === 'to') return String(computed.getPropertyValue('--tw-gradient-to') || '').trim();
            return '';
        };

        const rgbaForClass = (computed, parsed) => {
            if (!computed || !parsed) return null;
            const util = parsed.util;
            if (util === 'text') return parseRgba(normalizeColor(computed.color));
            if (util === 'bg') {
                const bg = normalizeColor(computed.backgroundColor);
                if (!bg) return null;
                const img = String(computed.backgroundImage || '').trim();
                if (img && img !== 'none' && img.includes('gradient')) return null;
                return parseRgba(bg);
            }
            if (util === 'border' || util === 'ring' || util === 'ring-offset' || util === 'divide') {
                return parseRgba(normalizeColor(computed.borderTopColor));
            }
            if (util === 'outline') return parseRgba(normalizeColor(computed.outlineColor));
            if (util === 'decoration') return parseRgba(normalizeColor(computed.textDecorationColor));
            if (util === 'fill') {
                const fill = String(computed.getPropertyValue('fill') || '').trim();
                return parseRgba(normalizeColor(fill));
            }
            if (util === 'stroke') {
                const stroke = String(computed.getPropertyValue('stroke') || '').trim();
                return parseRgba(normalizeColor(stroke));
            }
            if (util === 'from' || util === 'via' || util === 'to') {
                const stop = readGradientStop(computed, util);
                if (!stop) return null;
                return parseRgba(stop);
            }
            return null;
        };

        const excludedBases = new Set(['transparent', 'current', 'inherit', 'white', 'black']);

        updateClasses((cn, el) => {
            const parsed = parseColorClassToken(cn);
            if (!parsed || !parsed.value) return cn;
            if (!parsed.util) return cn;
            if (parsed.util === 'bg-gradient') return cn;

            const base = String(parsed.value.base || '').trim();
            const shade = String(parsed.value.shade || '').trim();
            if (!base) return cn;
            if (!shade && (excludedBases.has(base) || isStandardTailwindBase(base))) return cn;
            if (shade && isStandardTailwindBase(base)) return cn;

            const computed = getComputed(el);
            const rgba = rgbaForClass(computed, parsed);
            if (!rgba) return cn;
            if (Number(rgba.a) <= 0) return null;

            const nearest = nearestTailwindToken(rgba);
            if (!nearest || !nearest.base) return cn;

            const opacity = alphaToOpacity(rgba.a);
            const token = nearest.base + (nearest.shade ? '-' + nearest.shade : '') + (opacity ? '/' + opacity : '');
            const last = parsed.util + '-' + token;
            const nextParts = (parsed.parts || []).slice(0, -1).concat([last]);
            return joinVariants(nextParts);
        });
    };

    const stripRootColorDeclarationsFromStyleTags = () => {
        let changed = false;
        try {
            const styles = Array.from(document.querySelectorAll('style') || []);
            styles.forEach((style) => {
                const text = String(style.textContent || '');
                if (!text || (!text.includes('body') && !text.includes('html'))) return;
                let next = text;

                const stripProps = (ruleText) => {
                    let out = ruleText;
                    out = out.replace(/(^|[;{\\s])background-color\\s*:\\s*[^;]+;?/gi, '$1');
                    out = out.replace(/(^|[;{\\s])color\\s*:\\s*[^;]+;?/gi, '$1');
                    return out;
                };

                next = next.replace(/(?:html\\s*,\\s*)?body(?:\\s*,\\s*html)?\\s*\\{[^}]*\\}/gi, (m) => stripProps(m));
                next = next.replace(/html\\s*\\{[^}]*\\}/gi, (m) => stripProps(m));
                if (next !== text) {
                    style.textContent = next;
                    changed = true;
                }
            });
        } catch (err) {
            // noop
        }
        return changed;
    };

    const applyRootTextAndBgClasses = () => {
        try {
            const body = document.body;
            if (!body) return;
            const computed = window.getComputedStyle(body);
            const bg = parseRgba(normalizeColor(computed.backgroundColor));
            const fg = parseRgba(normalizeColor(computed.color));
            if (bg && Number(bg.a) > 0) {
                const nearest = nearestTailwindToken(bg);
                if (nearest && nearest.base) {
                    const opacity = alphaToOpacity(bg.a);
                    const token = nearest.base + (nearest.shade ? '-' + nearest.shade : '') + (opacity ? '/' + opacity : '');
                    removeBaseColorClasses(body, 'bg');
                    body.classList.add('bg-' + token);
                }
            }
            if (fg && Number(fg.a) > 0) {
                const nearest = nearestTailwindToken(fg);
                if (nearest && nearest.base) {
                    const opacity = alphaToOpacity(fg.a);
                    const token = nearest.base + (nearest.shade ? '-' + nearest.shade : '') + (opacity ? '/' + opacity : '');
                    removeBaseColorClasses(body, 'text');
                    body.classList.add('text-' + token);
                }
            }
        } catch (err) {
            // noop
        }
    };

    const standardizeColorsToTailwindPalette = () => {
        convertInlineColorsToTailwind();
        standardizeNonTokenColorClasses();
        applyRootTextAndBgClasses();
        stripRootColorDeclarationsFromStyleTags();
    };

    const COLOR_SHADE_INVERT = {
        '50': '950',
        '100': '900',
        '200': '800',
        '300': '700',
        '400': '600',
        '500': '500',
        '600': '400',
        '700': '300',
        '800': '200',
        '900': '100',
        '950': '50',
    };

    const splitVariants = (className) => {
        const input = String(className || '').trim();
        if (!input) return [];

        const parts = [];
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

    const joinVariants = (parts) => (parts || []).filter(Boolean).join(':');

    const parseTailwindColorValue = (raw) => {
        const value = String(raw || '').trim();
        if (!value) return null;

        const splitOpacity = value.split('/');
        const colorPart = splitOpacity[0] || '';
        const opacity = splitOpacity.length > 1 ? String(splitOpacity[1] || '').trim() : '';

        const pieces = colorPart.split('-').filter(Boolean);
        let shade = '';
        let base = '';
        const last = pieces.length ? pieces[pieces.length - 1] : '';
        if (/^\\d{2,3}$/.test(last)) {
            shade = last;
            base = pieces.slice(0, -1).join('-');
        } else {
            base = colorPart;
        }

        return {
            base: base || '',
            shade: shade || '',
            opacity: opacity || '',
            label: base && shade ? base + '-' + shade + (opacity ? '/' + opacity : '') : base + (opacity ? '/' + opacity : ''),
        };
    };

    const parseColorClassToken = (className) => {
        const parts = splitVariants(className);
        if (parts.length === 0) return null;

        const last = parts[parts.length - 1] || '';
        const isHover = parts.includes('hover');

        if (last.startsWith('bg-gradient-to-')) {
            return { kind: 'gradient', className, parts, isHover, util: 'bg-gradient', value: null };
        }

        const match = last.match(/^(text|bg|border|ring|ring-offset|divide|outline|decoration|shadow|fill|stroke|placeholder|caret|accent|from|via|to)-(.+)$/);
        if (!match) return null;

        const util = match[1];
        const rawValue = match[2];
        if (!rawValue) return null;

        const value = parseTailwindColorValue(rawValue);
        return {
            kind:
                util === 'text'
                    ? 'text'
                    : util === 'bg'
                        ? 'background'
                        : util === 'border' || util === 'ring' || util === 'ring-offset' || util === 'divide' || util === 'outline'
                            || util === 'decoration' || util === 'shadow' || util === 'fill' || util === 'stroke' || util === 'placeholder'
                            || util === 'caret' || util === 'accent'
                            ? 'border'
                            : 'gradient',
            className,
            parts,
            isHover,
            util,
            value,
        };
    };

    const inferSwatch = (computed, parsed) => {
        try {
            if (!computed || !parsed) return null;
            if (parsed.kind === 'text') {
                const c = normalizeColor(computed.color);
                return c ? { type: 'color', value: c } : null;
            }
            if (parsed.kind === 'background') {
                const bg = normalizeColor(computed.backgroundColor);
                const img = String(computed.backgroundImage || '').trim();
                if (img && img !== 'none' && img.includes('gradient')) return { type: 'gradient', value: img };
                return bg ? { type: 'color', value: bg } : null;
            }
            if (parsed.kind === 'border') {
                const br = normalizeColor(computed.borderTopColor);
                return br ? { type: 'color', value: br } : null;
            }
            if (parsed.kind === 'gradient') {
                const img = String(computed.backgroundImage || '').trim();
                if (img && img !== 'none') return { type: 'gradient', value: img };
                return null;
            }
            return null;
        } catch (err) {
            return null;
        }
    };

    const updateClasses = (transform) => {
        try {
            const excluded = new Set(['SCRIPT', 'STYLE']);
            const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT);
            let node = walker.currentNode;
            let safety = 0;
            const LIMIT = 2500;
            while (node && safety < LIMIT) {
                safety += 1;
                const el = node;
                if (isSelectable(el) && !excluded.has(el.tagName)) {
                    const current = Array.from(el.classList || []);
                    const removals = [];
                    const additions = [];
                    current.forEach((cn) => {
                        const next = transform(cn, el);
                        if (next === cn) return;
                        removals.push(cn);
                        if (next) additions.push(next);
                    });
                    if (removals.length > 0) removals.forEach((cn) => el.classList.remove(cn));
                    if (additions.length > 0) additions.forEach((cn) => el.classList.add(cn));
                }
                node = walker.nextNode();
            }
        } catch (err) {
            // noop
        }
    };

    const invertTailwindIntensity = () => {
        updateClasses((cn) => {
            const parsed = parseColorClassToken(cn);
            if (!parsed || !parsed.value) return cn;

            const baseRaw = String(parsed.value.base || '').trim();
            const shade = String(parsed.value.shade || '').trim();
            const opacity = String(parsed.value.opacity || '').trim();

            let base = baseRaw;
            let nextShade = shade;

            if (baseRaw === 'white') base = 'black';
            else if (baseRaw === 'black') base = 'white';

            if (shade && COLOR_SHADE_INVERT[shade]) nextShade = COLOR_SHADE_INVERT[shade];

            const nextValue = base + (nextShade ? '-' + nextShade : '') + (opacity ? '/' + opacity : '');
            const last = parsed.util + '-' + nextValue;
            const nextParts = parsed.parts.slice(0, -1).concat([last]);
            return joinVariants(nextParts);
        });
    };

    const replaceThemeColor = (fromBase, toBase) => {
        const from = String(fromBase || '').trim();
        const to = String(toBase || '').trim();
        if (!from || !to) return;
        if (from === to) return;

        updateClasses((cn) => {
            const parsed = parseColorClassToken(cn);
            if (!parsed || !parsed.value) return cn;

            if (String(parsed.value.base || '').trim() !== from) return cn;
            if (!String(parsed.value.shade || '').trim()) return cn;

            const opacity = String(parsed.value.opacity || '').trim();
            const nextValue = to + '-' + parsed.value.shade + (opacity ? '/' + opacity : '');
            const last = parsed.util + '-' + nextValue;
            const nextParts = parsed.parts.slice(0, -1).concat([last]);
            return joinVariants(nextParts);
        });
    };

    const replaceThemeColorsBulk = (fromBases, toBase) => {
        const to = String(toBase || '').trim();
        const list = Array.isArray(fromBases) ? fromBases : [];
        if (!to || list.length === 0) return;

        const map = new Map();
        list.forEach((value) => {
            const from = String(value || '').trim();
            if (!from || from === to) return;
            map.set(from, to);
        });
        if (map.size === 0) return;

        updateClasses((cn) => {
            const parsed = parseColorClassToken(cn);
            if (!parsed || !parsed.value) return cn;

            const from = String(parsed.value.base || '').trim();
            if (!from || !map.has(from)) return cn;
            if (!String(parsed.value.shade || '').trim()) return cn;

            const nextBase = map.get(from);
            const opacity = String(parsed.value.opacity || '').trim();
            const nextValue = nextBase + '-' + parsed.value.shade + (opacity ? '/' + opacity : '');
            const last = parsed.util + '-' + nextValue;
            const nextParts = parsed.parts.slice(0, -1).concat([last]);
            return joinVariants(nextParts);
        });
    };

    const applyThemePreset = (toBase) => {
        const to = String(toBase || '').trim();
        if (!to) return;

        updateClasses((cn) => {
            const parsed = parseColorClassToken(cn);
            if (!parsed || !parsed.value) return cn;

            const base = String(parsed.value.base || '').trim();
            if (!base) return cn;
            if (base === 'white' || base === 'black') return cn;
            if (!String(parsed.value.shade || '').trim()) return cn;
            if (base === to) return cn;

            const opacity = String(parsed.value.opacity || '').trim();
            const nextValue = to + '-' + parsed.value.shade + (opacity ? '/' + opacity : '');
            const last = parsed.util + '-' + nextValue;
            const nextParts = parsed.parts.slice(0, -1).concat([last]);
            return joinVariants(nextParts);
        });
    };

    const removeThemeColor = (fromBase) => {
        const from = String(fromBase || '').trim();
        if (!from) return;

        updateClasses((cn) => {
            const parsed = parseColorClassToken(cn);
            if (!parsed || !parsed.value) return cn;
            if (String(parsed.value.base || '').trim() !== from) return cn;
            return null;
        });
    };

    const replaceColorClass = (fromClass, toValue) => {
        const from = String(fromClass || '').trim();
        const nextValue = String(toValue || '').trim();
        if (!from || !nextValue) return;

        const parsedFrom = parseColorClassToken(from);
        if (!parsedFrom) return;
        if (!parsedFrom.util) return;
        if (!parsedFrom.value) return;

        const desired = parseTailwindColorValue(nextValue) || parseTailwindColorValue(nextValue.replace(/^[^a-zA-Z]+/, ''));
        if (!desired) return;

        updateClasses((cn) => {
            if (cn !== from) return cn;
            const opacity = desired.opacity ? desired.opacity : String(parsedFrom.value.opacity || '').trim();
            const base = desired.base;
            const shade = desired.shade;
            const value = base + (shade ? '-' + shade : '') + (opacity ? '/' + opacity : '');
            const last = parsedFrom.util + '-' + value;
            const nextParts = parsedFrom.parts.slice(0, -1).concat([last]);
            return joinVariants(nextParts);
        });
    };

    const replaceColorClassWithTokens = (payload) => {
        const fromClass = String(payload && (payload.fromClass || payload.className || payload.from) || '').trim();
        const toTokensRaw = payload && (payload.toTokens || payload.tokens || payload.to || payload.value || payload.toValue);
        const toTokens = String(toTokensRaw || '').trim().split(/\s+/).filter(Boolean);
        if (!fromClass || toTokens.length === 0) return;

        try {
            const excluded = new Set(['SCRIPT', 'STYLE']);
            const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT);
            let node = walker.currentNode;
            let safety = 0;
            const LIMIT = 2500;
            while (node && safety < LIMIT) {
                safety += 1;
                const el = node;
                if (isSelectable(el) && !excluded.has(el.tagName)) {
                    if (!el.classList || !el.classList.contains(fromClass)) {
                        node = walker.nextNode();
                        continue;
                    }
                    try {
                        el.classList.remove(fromClass);
                    } catch (err) {
                        // noop
                    }
                    toTokens.forEach((t) => {
                        try {
                            el.classList.add(t);
                        } catch (err) {
                            // noop
                        }
                    });
                }
                node = walker.nextNode();
            }
        } catch (err) {
            // noop
        }
    };

    const updateGradientRecipe = (payload) => {
        const fromRecipe = String(payload && (payload.fromRecipe || payload.from || payload.className || payload.recipe) || '').trim();
        const toRecipe = String(payload && (payload.toRecipe || payload.to) || '').trim();
        if (!fromRecipe || !toRecipe) return;
        if (fromRecipe === toRecipe) return;

        const fromTokens = fromRecipe.split(/\s+/).filter(Boolean);
        const toTokens = toRecipe.split(/\s+/).filter(Boolean);
        if (fromTokens.length === 0 || toTokens.length === 0) return;

        try {
            const excluded = new Set(['SCRIPT', 'STYLE']);
            const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT);
            let node = walker.currentNode;
            let safety = 0;
            const LIMIT = 2500;
            while (node && safety < LIMIT) {
                safety += 1;
                const el = node;
                if (isSelectable(el) && !excluded.has(el.tagName)) {
                    const recipe = gradientRecipeFromElement(el);
                    if (recipe && recipe === fromRecipe) {
                        fromTokens.forEach((t) => {
                            try {
                                el.classList.remove(t);
                            } catch (err) {
                                // noop
                            }
                        });
                        toTokens.forEach((t) => {
                            try {
                                el.classList.add(t);
                            } catch (err) {
                                // noop
                            }
                        });
                    }
                }
                node = walker.nextNode();
            }
        } catch (err) {
            // noop
        }
    };

    const removeColorClass = (className) => {
        const cn = String(className || '').trim();
        if (!cn) return;
        updateClasses((existing) => (existing === cn ? null : existing));
    };

    const COLOR_HIGHLIGHT_ATTR = 'data-aether-color-highlight';

    const ensureColorHighlightStyle = () => {
        let style = document.querySelector('style[data-aether-color-highlight-style]');
        if (!style) {
            style = document.createElement('style');
            style.setAttribute('data-aether-color-highlight-style', 'true');
            (document.head || document.documentElement).appendChild(style);
        }
        style.textContent = [
            '[' + COLOR_HIGHLIGHT_ATTR + '="true"]{',
            'outline:2px solid rgba(59,130,246,0.55)!important;',
            'outline-offset:2px!important;',
            '}',
        ].join('');
    };

    const setColorHighlight = (payload) => {
        const enabled = Boolean(payload && payload.enabled);
        const className = payload && payload.className != null ? String(payload.className).trim() : '';
        const themeBase = payload && payload.themeBase != null ? String(payload.themeBase).trim() : '';

        try {
            document.querySelectorAll('[' + COLOR_HIGHLIGHT_ATTR + ']').forEach((node) => node.removeAttribute(COLOR_HIGHLIGHT_ATTR));
        } catch (err) {
            // noop
        }
        if (!enabled) return;
        ensureColorHighlightStyle();

        try {
            const excluded = new Set(['SCRIPT', 'STYLE']);
            const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT);
            let node = walker.currentNode;
            let safety = 0;
            const LIMIT = 2500;
            while (node && safety < LIMIT) {
                safety += 1;
                const el = node;
                if (isSelectable(el) && !excluded.has(el.tagName)) {
                    const classes = Array.from(el.classList || []);
                    let matched = false;
                    if (className) matched = classes.includes(className);
                    else if (themeBase) {
                        matched = classes.some((cn) => {
                            const parsed = parseColorClassToken(cn);
                            return parsed && parsed.value && String(parsed.value.base || '').trim() === themeBase;
                        });
                    }
                    if (matched) el.setAttribute(COLOR_HIGHLIGHT_ATTR, 'true');
                }
                node = walker.nextNode();
            }
        } catch (err) {
            // noop
        }
    };

    const isGradientRecipeToken = (token) => {
        const t = String(token || '').trim();
        if (!t) return false;
        const parts = splitVariants(t);
        if (parts.length === 0) return false;
        const last = String(parts[parts.length - 1] || '').trim();
        if (!last) return false;
        if (last.startsWith('bg-gradient-to-')) return true;
        if (last.startsWith('bg-[radial-gradient')) return true;
        if (last.startsWith('from-')) return true;
        if (last.startsWith('via-')) return true;
        if (last.startsWith('to-')) return true;
        return false;
    };

    const gradientRecipeFromElement = (el) => {
        try {
            if (!el || !el.classList) return '';
            const tokens = Array.from(el.classList || []).filter(isGradientRecipeToken);
            if (tokens.length === 0) return '';

            const lastPart = (t) => {
                const parts = splitVariants(String(t || '').trim());
                return String(parts[parts.length - 1] || '').trim();
            };

            const hasDirection = tokens.some((t) => {
                const last = lastPart(t);
                return last.startsWith('bg-gradient-to-') || last.startsWith('bg-[radial-gradient');
            });
            const hasFrom = tokens.some((t) => lastPart(t).startsWith('from-'));
            const hasTo = tokens.some((t) => lastPart(t).startsWith('to-'));
            if (!hasDirection || !hasFrom || !hasTo) return '';

            return tokens.join(' ');
        } catch (err) {
            return '';
        }
    };

    const getColorsReport = () => {
        const foundCounts = new Map();
        const foundMeta = new Map();
        const gradientCounts = new Map();
        const gradientMeta = new Map();
        const themeElementCounts = new Map();
        const themeSample = new Map();
        const shadeSignals = { light: 0, dark: 0 };
        const inlineColorElements = new Set();
        const nonTokenColorElements = new Set();

        try {
            assignIds(document.body);
            const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT);
            let node = walker.currentNode;
            let safety = 0;
            const LIMIT = 2500;
            while (node && safety < LIMIT) {
                safety += 1;
                const el = node;
                if (isSelectable(el)) {
                    const computed = window.getComputedStyle(el);
                    const id = String(el.getAttribute(ID) || '').trim();
                    const classes = Array.from(el.classList || []);

                    if (id && hasInlineColorStyles(el)) inlineColorElements.add(id);

                    const recipe = gradientRecipeFromElement(el);
                    if (recipe) {
                        gradientCounts.set(recipe, (gradientCounts.get(recipe) || 0) + 1);
                        if (!gradientMeta.has(recipe)) {
                            const img = String(computed.backgroundImage || '').trim();
                            gradientMeta.set(recipe, {
                                kind: 'gradient',
                                isHover: false,
                                valueLabel: 'Gradient',
                                swatch: img && img !== 'none' ? { type: 'gradient', value: img } : null,
                            });
                        }
                    }

                    classes.forEach((cn) => {
                        if (isGradientRecipeToken(cn)) return;
                        const parsed = parseColorClassToken(cn);
                        if (!parsed) return;
                        if (parsed.kind === 'gradient') return;

                        foundCounts.set(cn, (foundCounts.get(cn) || 0) + 1);

                        if (!foundMeta.has(cn)) {
                            foundMeta.set(cn, {
                                kind: parsed.kind,
                                isHover: Boolean(parsed.isHover),
                                valueLabel: parsed.value ? parsed.value.label : parsed.util,
                                swatch: inferSwatch(computed, parsed),
                            });
                        }

                        if (parsed.value && parsed.value.base && parsed.value.shade) {
                            const base = parsed.value.base;
                            if (id) {
                                let set = themeElementCounts.get(base);
                                if (!set) {
                                    set = new Set();
                                    themeElementCounts.set(base, set);
                                }
                                set.add(id);
                            }
                            if (!themeSample.has(base)) {
                                themeSample.set(base, {
                                    representative: base + '-500',
                                    swatch: inferSwatch(computed, parsed),
                                });
                            }

                            const shade = parsed.value.shade;
                            const shadeNumber = Number.parseInt(String(shade), 10);
                            if (Number.isFinite(shadeNumber)) {
                                if (shadeNumber <= 400) shadeSignals.light += 1;
                                if (shadeNumber >= 600) shadeSignals.dark += 1;
                            }
                        }

                        if (id && parsed.value && parsed.value.base) {
                            const base = String(parsed.value.base || '').trim();
                            const shade = String(parsed.value.shade || '').trim();
                            const excludedBases = new Set(['transparent', 'current', 'inherit', 'white', 'black']);
                            if (!shade && base && !excludedBases.has(base) && !isStandardTailwindBase(base)) {
                                nonTokenColorElements.add(id);
                            }
                        }
                    });
                }
                node = walker.nextNode();
            }
        } catch (err) {
            // noop
        }

        const tokenFound = Array.from(foundCounts.entries())
            .map(([className, count]) => {
                const meta = foundMeta.get(className) || {};
                return { type: 'token', className, count, ...meta };
            });

        const gradientFound = Array.from(gradientCounts.entries())
            .map(([recipe, count]) => {
                const meta = gradientMeta.get(recipe) || {};
                return { type: 'gradient', className: recipe, recipe, count, ...meta };
            });

        const found = tokenFound
            .concat(gradientFound)
            .sort((a, b) => b.count - a.count || String(a.className).localeCompare(String(b.className)))
            .slice(0, 140);

        const themeColors = Array.from(themeElementCounts.entries())
            .map(([base, set]) => {
                const sample = themeSample.get(base) || {};
                return {
                    base,
                    count: set && typeof set.size === 'number' ? set.size : 0,
                    representative: sample.representative || base + '-500',
                    swatch: sample.swatch || null,
                };
            })
            .sort((a, b) => b.count - a.count || String(a.base).localeCompare(String(b.base)))
            .slice(0, 24);

        return {
            modeGuess: shadeSignals.dark > shadeSignals.light ? 'dark' : 'light',
            themeColors,
            found,
            inlineColorCount: inlineColorElements.size,
            nonTokenColorCount: nonTokenColorElements.size,
        };
    };

    const getAssetsReport = () => {
        const images = new Map();
        try {
            document.querySelectorAll('img[src]').forEach((node) => {
                const src = String(node.getAttribute('src') || '').trim();
                if (!src) return;
                images.set(src, (images.get(src) || 0) + 1);
            });
        } catch (err) {
            // noop
        }
        return {
            images: Array.from(images.entries())
                .map(([src, count]) => ({ src, count }))
                .sort((a, b) => b.count - a.count),
        };
    };

    const setStyleProperty = (target, property, value) => {
        if (!target || !isSelectable(target)) return;
        const prop = String(property || '').trim();
        if (!prop) return;
        if (value == null || String(value) === '') {
            try {
                target.style.removeProperty(prop);
            } catch (err) {
                // noop
            }
            return;
        }
        try {
            target.style.setProperty(prop, String(value));
        } catch (err) {
            // noop
        }
    };

    document.addEventListener(
        'click',
        (event) => {
            const el = closestSelectable(event.target);
            if (!el) return;
            event.preventDefault();
            event.stopPropagation();
            select(el);
        },
        true
    );

    document.addEventListener(
        'mouseover',
        (event) => {
            const el = closestSelectable(event.target);
            clearAttr(HOV);
            if (el) el.setAttribute(HOV, 'true');
        },
        true
    );

    document.addEventListener('mouseout', () => clearAttr(HOV), true);

    addEventListener('error', (event) =>
        post('error', {
            message: String((event && event.message) || (event && event.error && event.error.message) || 'Unknown runtime error'),
        })
    );

    addEventListener('unhandledrejection', (event) =>
        post('error', {
            message: String((event && event.reason && (event.reason.message || event.reason.toString())) || 'Unhandled promise rejection'),
        })
    );

    const label = (el) => String(el.tagName || '').toLowerCase();

    const buildTree = () => {
        assignIds(document.body);
        let count = 0;
        const MAX = 1200;
        const MAX_DEPTH = 10;

        const walk = (el, depth) => {
            if (!el || count >= MAX) return null;
            if (!isSelectable(el)) return null;
            const id = el.getAttribute(ID) || '';
            if (!id) return null;
            count += 1;
            const node = { id, tag: label(el), label: label(el), children: [] };
            if (depth >= MAX_DEPTH) return node;
            try {
                const kids = Array.from(el.children || []);
                for (let i = 0; i < kids.length && count < MAX; i += 1) {
                    const child = walk(kids[i], depth + 1);
                    if (child) node.children.push(child);
                }
            } catch (err) {
                // noop
            }
            return node;
        };

        const roots = [];
        try {
            const top = Array.from((document.body && document.body.children) || []);
            for (let i = 0; i < top.length && count < MAX; i += 1) {
                const child = walk(top[i], 0);
                if (child) roots.push(child);
            }
        } catch (err) {
            // noop
        }

        return { id: '', tag: 'body', label: 'body', children: roots };
    };

    addEventListener('message', (event) => {
        if (event.source !== parent) return;
        const data = event && event.data;
        if (!data || data.source !== SOURCE || data.token !== TOKEN || data.type !== 'command') return;

        const cmd = data.command;
        const payload = data.payload || {};

        try {
            if (cmd === 'getHtml') {
                post('html', { html: document.documentElement.outerHTML });
                return;
            }

            if (cmd === 'getFontsReport') {
                post('fontsReport', getFontsReport());
                return;
            }

            if (cmd === 'removeUnusedFonts') {
                removeUnusedFonts();
                post('html', { html: document.documentElement.outerHTML });
                post('fontsReport', getFontsReport());
                return;
            }

            if (cmd === 'setTypography') {
                applyTypography(payload);
                post('html', { html: document.documentElement.outerHTML });
                post('fontsReport', getFontsReport());
                return;
            }

            if (cmd === 'setDetectedFontStyle') {
                applyDetectedFontStyle(payload);
                post('html', { html: document.documentElement.outerHTML });
                post('fontsReport', getFontsReport());
                return;
            }

            if (cmd === 'disableFont') {
                disableFont(payload);
                post('html', { html: document.documentElement.outerHTML });
                post('fontsReport', getFontsReport());
                return;
            }

            if (cmd === 'setFontClassFamily') {
                setFontClassFamily(payload);
                post('html', { html: document.documentElement.outerHTML });
                post('fontsReport', getFontsReport());
                return;
            }

            if (cmd === 'setFontClassStyle') {
                setFontClassStyle(payload);
                post('html', { html: document.documentElement.outerHTML });
                post('fontsReport', getFontsReport());
                return;
            }

            if (cmd === 'setClassHighlight') {
                setClassHighlight(payload);
                return;
            }

            if (cmd === 'getColorsReport') {
                post('colorsReport', getColorsReport());
                return;
            }

            if (cmd === 'invertColorMode') {
                invertTailwindIntensity();
                post('html', { html: document.documentElement.outerHTML });
                post('colorsReport', getColorsReport());
                return;
            }

            if (cmd === 'replaceThemeColor') {
                replaceThemeColor(payload.fromBase, payload.toBase);
                post('html', { html: document.documentElement.outerHTML });
                post('colorsReport', getColorsReport());
                return;
            }

            if (cmd === 'replaceThemeColorsBulk') {
                replaceThemeColorsBulk(payload.fromBases, payload.toBase);
                post('html', { html: document.documentElement.outerHTML });
                post('colorsReport', getColorsReport());
                return;
            }

            if (cmd === 'applyThemePreset') {
                applyThemePreset(payload.toBase || payload.base);
                post('html', { html: document.documentElement.outerHTML });
                post('colorsReport', getColorsReport());
                return;
            }

            if (cmd === 'removeThemeColor') {
                removeThemeColor(payload.base || payload.fromBase);
                post('html', { html: document.documentElement.outerHTML });
                post('colorsReport', getColorsReport());
                return;
            }

            if (cmd === 'replaceColorClass') {
                replaceColorClass(payload.className || payload.fromClass, payload.toValue || payload.value);
                post('html', { html: document.documentElement.outerHTML });
                post('colorsReport', getColorsReport());
                return;
            }

            if (cmd === 'replaceColorClassWithTokens') {
                replaceColorClassWithTokens(payload);
                post('html', { html: document.documentElement.outerHTML });
                post('colorsReport', getColorsReport());
                return;
            }

            if (cmd === 'updateGradientRecipe') {
                updateGradientRecipe(payload);
                post('html', { html: document.documentElement.outerHTML });
                post('colorsReport', getColorsReport());
                return;
            }

            if (cmd === 'removeColorClass') {
                removeColorClass(payload.className || payload.value);
                post('html', { html: document.documentElement.outerHTML });
                post('colorsReport', getColorsReport());
                return;
            }

            if (cmd === 'convertInlineColorsToTailwind') {
                convertInlineColorsToTailwind();
                post('html', { html: document.documentElement.outerHTML });
                post('colorsReport', getColorsReport());
                return;
            }

            if (cmd === 'standardizeColorsToTailwindPalette') {
                standardizeColorsToTailwindPalette();
                post('html', { html: document.documentElement.outerHTML });
                post('colorsReport', getColorsReport());
                return;
            }

            if (cmd === 'setColorHighlight') {
                setColorHighlight(payload);
                return;
            }

            if (cmd === 'getAssetsReport') {
                post('assetsReport', getAssetsReport());
                return;
            }

            assignIds(document.body);

            if (cmd === 'selectById') {
                const el = findById(payload.id || '');
                if (el && isSelectable(el)) select(el);
                return;
            }

            if (cmd === 'getLayers') {
                post('layers', { tree: buildTree() });
                return;
            }

            const target = payload.id ? findById(payload.id) : getSelected();

            if (cmd === 'getElementRect') {
                if (!target || !isSelectable(target)) {
                    post('elementRect', null);
                    return;
                }
                const rect = target.getBoundingClientRect();
                post('elementRect', {
                    id: target.getAttribute(ID) || '',
                    rect: {
                        left: rect.left,
                        top: rect.top,
                        width: rect.width,
                        height: rect.height,
                    },
                    viewport: {
                        width: window.innerWidth,
                        height: window.innerHeight,
                    },
                });
                return;
            }

            if (cmd === 'getOuterHtml') {
                if (!target || !isSelectable(target)) return;
                post('outerHtml', { id: target.getAttribute(ID) || '', html: target.outerHTML });
                return;
            }

            if (cmd === 'appendCss') {
                appendCss(payload.cssText || payload.css || '', payload.title || '');
                post('html', { html: document.documentElement.outerHTML });
                return;
            }

            if (cmd === 'appendScript') {
                appendScript(payload.jsText || payload.js || '', payload.title || '');
                post('html', { html: document.documentElement.outerHTML });
                return;
            }

            if (cmd === 'applyClass') {
                if (!target || !isSelectable(target)) return;
                const className = String(payload.className || '').trim();
                if (!className) return;
                className.split(/\\s+/).filter(Boolean).forEach((cn) => target.classList.add(cn));
                select(target);
                post('html', { html: document.documentElement.outerHTML });
                return;
            }

            if (cmd === 'setStyleProperty') {
                if (!target || !isSelectable(target)) return;
                setStyleProperty(target, payload.property, payload.value);
                select(target);
                post('html', { html: document.documentElement.outerHTML });
                return;
            }

            if (!target || !isSelectable(target)) return;

            if (cmd === 'setOuterHtml') {
                const html = String(payload.html || payload.outerHtml || '').trim();
                if (!html) return;
                const next = parseElement(html);
                if (!next) return;
                next.removeAttribute(SEL);
                next.removeAttribute(HOV);
                next.removeAttribute(ID);
                assignIds(next);
                target.replaceWith(next);
                select(next);
                post('html', { html: document.documentElement.outerHTML });
                return;
            }

            if (cmd === 'setText') {
                if (target.children && target.children.length > 0) return;
                target.textContent = String(payload.text ?? '');
                select(target);
                post('html', { html: document.documentElement.outerHTML });
                return;
            }

            if (cmd === 'setAttr') {
                const name = String(payload.name || '').trim();
                if (!name) return;
                const value = payload.value == null ? '' : String(payload.value);
                if (!value) target.removeAttribute(name);
                else target.setAttribute(name, value);
                select(target);
                post('html', { html: document.documentElement.outerHTML });
                return;
            }

            if (cmd === 'duplicate') {
                const cloned = duplicate(target);
                if (cloned && cloned.nodeType === 1) select(cloned);
                post('html', { html: document.documentElement.outerHTML });
                return;
            }

            if (cmd === 'delete') {
                target.remove();
                clearAttr(SEL);
                post('selection', null);
                post('html', { html: document.documentElement.outerHTML });
                return;
            }
        } catch (err) {
            post('error', { message: String((err && err.message) || err) });
        }
    });

    init();
})();`;
}
