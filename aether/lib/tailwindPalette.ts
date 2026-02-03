import colors from 'tailwindcss/colors';

const BASES = [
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
    'black',
    'white',
] as const;

const SHADES = ['50', '100', '200', '300', '400', '500', '600', '700', '800', '900', '950'] as const;

type TailwindColors = typeof colors;
type TailwindColorValue = TailwindColors[keyof TailwindColors];

type TailwindPalette = Record<string, Record<string, string> | string>;

export const TW_COLOR_PALETTE: TailwindPalette = (() => {
    const out: TailwindPalette = {};
    for (const base of BASES) {
        const value = (colors as unknown as Record<string, TailwindColorValue>)[base];
        if (!value) continue;
        if (typeof value === 'string') {
            out[base] = value;
            continue;
        }
        const entry: Record<string, string> = {};
        for (const shade of SHADES) {
            const hex = (value as unknown as Record<string, unknown>)[shade];
            if (typeof hex === 'string') entry[shade] = hex;
        }
        if (Object.keys(entry).length) out[base] = entry;
    }
    return out;
})();
