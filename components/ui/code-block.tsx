"use client";

import { useMemo } from "react";
import Prism from "prismjs";
import "prismjs/components/prism-markup";
import "prismjs/components/prism-css";
import "prismjs/components/prism-javascript";
import "prismjs/components/prism-json";
import "prismjs/components/prism-typescript";

export type CodeBlockLanguage =
  | "html"
  | "css"
  | "javascript"
  | "typescript"
  | "json"
  | "text";

type CodeBlockProps = {
  code: string;
  language?: CodeBlockLanguage;
  showLineNumbers?: boolean;
  wrapLongLines?: boolean;
  className?: string;
};

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function prismLanguage(language: CodeBlockLanguage) {
  if (language === "html") return Prism.languages.markup;
  if (language === "css") return Prism.languages.css;
  if (language === "javascript") return Prism.languages.javascript;
  if (language === "typescript") return Prism.languages.typescript;
  if (language === "json") return Prism.languages.json;
  return null;
}

function toPrismAlias(language: CodeBlockLanguage) {
  if (language === "html") return "markup";
  if (language === "typescript") return "typescript";
  return language;
}

export function CodeBlock({
  code,
  language = "text",
  showLineNumbers = false,
  wrapLongLines = true,
  className = "",
}: CodeBlockProps) {
  const html = useMemo(() => {
    const normalized = String(code || "");
    const lines = normalized.split("\n");
    const grammar = prismLanguage(language);
    const alias = toPrismAlias(language);

    return lines
      .map((line, index) => {
        const lineNumber = index + 1;
        const highlighted = grammar
          ? Prism.highlight(line, grammar, alias)
          : escapeHtml(line);
        const gutter = showLineNumbers
          ? `<span class="aether-code-block__gutter">${lineNumber}</span>`
          : "";
        return `<div class="aether-code-block__line">${gutter}<span class="aether-code-block__content">${highlighted || "&nbsp;"}</span></div>`;
      })
      .join("");
  }, [code, language, showLineNumbers]);

  return (
    <div className={`aether-code-block ${className}`.trim()}>
      <style>{`
.aether-code-block {
  height: 100%;
  width: 100%;
  border-radius: 1rem;
  border: 1px solid hsl(var(--border));
  background: #0c1216;
  color: #e4e4e7;
  overflow: auto;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace;
  font-size: 12px;
  line-height: 1.4;
}
.aether-code-block__line {
  display: flex;
  gap: 12px;
}
.aether-code-block__gutter {
  width: 40px;
  flex: 0 0 auto;
  text-align: right;
  color: #52525b;
  user-select: none;
}
.aether-code-block__content {
  min-width: 0;
  flex: 1 1 auto;
  white-space: ${wrapLongLines ? "pre-wrap" : "pre"};
  word-break: ${wrapLongLines ? "break-word" : "normal"};
  overflow-wrap: ${wrapLongLines ? "anywhere" : "normal"};
}
.aether-code-block__inner {
  padding: 16px;
}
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
        className="aether-code-block__inner"
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </div>
  );
}
