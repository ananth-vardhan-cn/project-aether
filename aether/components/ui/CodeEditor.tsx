'use client';

import React, { useEffect, useMemo, useRef } from 'react';
import Prism from 'prismjs';
import 'prismjs/components/prism-markup';
import 'prismjs/components/prism-css';
import 'prismjs/components/prism-javascript';
import 'prismjs/components/prism-json';

type SupportedLanguage = 'html' | 'css' | 'javascript' | 'json' | 'text';

type Props = {
    value: string;
    onChange?: (next: string) => void;
    language: SupportedLanguage;
    readOnly?: boolean;
    showLineNumbers?: boolean;
    highlightLine?: number;
    scrollToLine?: number;
    className?: string;
};

function escapeHtml(value: string) {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

function prismLanguage(lang: SupportedLanguage) {
    if (lang === 'html') return Prism.languages.markup;
    if (lang === 'css') return Prism.languages.css;
    if (lang === 'javascript') return Prism.languages.javascript;
    if (lang === 'json') return Prism.languages.json;
    return null;
}

export function CodeEditor({
    value,
    onChange,
    language,
    readOnly = false,
    showLineNumbers = true,
    highlightLine = 0,
    scrollToLine = 0,
    className = '',
}: Props) {
    const textareaRef = useRef<HTMLTextAreaElement | null>(null);
    const preRef = useRef<HTMLDivElement | null>(null);

    const highlightedHtml = useMemo(() => {
        const lines = (value ?? '').split('\n');
        const lang = prismLanguage(language);

        return lines
            .map((line, index) => {
                const lineNumber = index + 1;
                const isHighlighted = highlightLine === lineNumber;
                const code = lang
                    ? Prism.highlight(line, lang, language === 'html' ? 'markup' : language)
                    : escapeHtml(line);

                const gutter = showLineNumbers
                    ? `<span class="aether-code-gutter">${lineNumber}</span>`
                    : '';

                return `
<div class="aether-code-line ${isHighlighted ? 'aether-code-line--highlight' : ''}" data-code-line="${lineNumber}">
  ${gutter}
  <span class="aether-code-content">${code || '&nbsp;'}</span>
</div>`.trim();
            })
            .join('');
    }, [highlightLine, language, showLineNumbers, value]);

    useEffect(() => {
        const textarea = textareaRef.current;
        const pre = preRef.current;
        if (!textarea || !pre) return;
        pre.scrollTop = textarea.scrollTop;
        pre.scrollLeft = textarea.scrollLeft;
    }, [value]);

    useEffect(() => {
        if (!scrollToLine) return;
        const textarea = textareaRef.current;
        const pre = preRef.current;
        if (!textarea || !pre) return;

        const target = pre.querySelector(`[data-code-line="${scrollToLine}"]`) as HTMLElement | null;
        if (!target) return;
        target.scrollIntoView({ block: 'center' });

        // Best-effort sync: copy pre scroll position into textarea.
        textarea.scrollTop = pre.scrollTop;
        textarea.scrollLeft = pre.scrollLeft;
    }, [scrollToLine]);

    useEffect(() => {
        const textarea = textareaRef.current;
        const pre = preRef.current;
        if (!textarea || !pre) return;

        const onScroll = () => {
            pre.scrollTop = textarea.scrollTop;
            pre.scrollLeft = textarea.scrollLeft;
        };
        textarea.addEventListener('scroll', onScroll);
        return () => textarea.removeEventListener('scroll', onScroll);
    }, []);

    return (
        <div className={`relative w-full h-full ${showLineNumbers ? '' : 'aether-code-editor--no-gutter'} ${className}`}>
            <style>{`
.aether-code-editor {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace;
  font-size: 12px;
  line-height: 1.35;
}
.aether-code-pre {
  position: absolute;
  inset: 0;
  margin: 0;
  padding: 12px;
  overflow-y: auto;
  overflow-x: hidden;
  background: #000;
  color: #e4e4e7;
  white-space: normal;
}
.aether-code-textarea {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  padding: 12px;
  border: 0;
  resize: none;
  outline: none;
  background: transparent;
  color: transparent;
  caret-color: #e4e4e7;
  overflow-y: auto;
  overflow-x: hidden;
  white-space: pre-wrap;
  word-break: break-word;
  overflow-wrap: anywhere;
}
.aether-code-line {
  display: flex;
  gap: 12px;
  padding: 0;
  border-radius: 0;
}
.aether-code-editor--no-gutter .aether-code-line {
  gap: 0;
}
.aether-code-line--highlight {
  background: rgba(163, 230, 53, 0.10);
  box-shadow: inset 0 0 0 1px rgba(163, 230, 53, 0.30);
}
.aether-code-gutter {
  width: 40px;
  flex: 0 0 auto;
  text-align: right;
  color: #52525b;
  user-select: none;
}
.aether-code-content {
  min-width: 0;
  flex: 1 1 auto;
  white-space: pre-wrap;
  word-break: break-word;
  overflow-wrap: anywhere;
}
/* Prism-ish token colors (Badger-like dark) */
.token.comment { color: #71717a; }
.token.prolog, .token.doctype, .token.cdata { color: #a1a1aa; }
.token.punctuation { color: #a1a1aa; }
.token.tag, .token.attr-name, .token.namespace { color: #7dd3fc; }
.token.attr-value, .token.string, .token.char, .token.inserted { color: #86efac; }
.token.property, .token.boolean, .token.number, .token.constant, .token.symbol, .token.deleted { color: #fda4af; }
.token.selector, .token.function, .token.keyword, .token.atrule { color: #c4b5fd; }
.token.operator, .token.entity, .token.url { color: #fbbf24; }
`}</style>

            <div
                ref={preRef}
                className="aether-code-pre aether-code-editor"
                aria-hidden
                dangerouslySetInnerHTML={{ __html: highlightedHtml }}
            />
            <textarea
                ref={textareaRef}
                className="aether-code-textarea aether-code-editor"
                spellCheck={false}
                value={value}
                readOnly={readOnly}
                onChange={(e) => onChange?.(e.target.value)}
            />
        </div>
    );
}
