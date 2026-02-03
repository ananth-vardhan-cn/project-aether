'use client';

type FormatHtmlOptions = {
    printWidth?: number;
};

export async function formatHtml(html: string, options: FormatHtmlOptions = {}) {
    const source = (html ?? '').trim();
    if (!source) return '';

    const prettier = await import('prettier/standalone');
    const htmlPlugin = await import('prettier/plugins/html');

    return prettier.format(source, {
        parser: 'html',
        plugins: [htmlPlugin],
        printWidth: options.printWidth ?? 90,
        tabWidth: 2,
        useTabs: false,
        singleQuote: false,
        htmlWhitespaceSensitivity: 'css',
        bracketSameLine: false,
    });
}

