import type { ComponentDetail } from "@/lib/components-types";

export type PreviewStage = "custom" | "dark";

const FONT_MAP: Record<string, { family: string; google: string }> = {
  "font-geist": {
    family: "Geist",
    google: "Geist:wght@300;400;500;600;700",
  },
  "font-geist-mono": {
    family: "Geist Mono",
    google: "Geist+Mono:wght@300;400;500;600;700",
  },
  "font-jakarta": {
    family: "Plus Jakarta Sans",
    google: "Plus+Jakarta+Sans:wght@300;400;500;600;700;800",
  },
  "font-manrope": {
    family: "Manrope",
    google: "Manrope:wght@300;400;500;600;700;800",
  },
  "font-montserrat": {
    family: "Montserrat",
    google: "Montserrat:wght@300;400;500;600;700",
  },
  "font-poppins": {
    family: "Poppins",
    google: "Poppins:wght@300;400;500;600;700",
  },
  "font-roboto": {
    family: "Roboto",
    google: "Roboto:wght@300;400;500;700",
  },
};

function isUnicornStudioEmbed(html: string) {
  const source = String(html || "");
  return /\bdata-us-project\b/i.test(source) || /\bunicornstudio\b/i.test(source);
}

function hasTailwindCdn(html: string) {
  const source = String(html || "");
  return /cdn\.tailwindcss\.com/i.test(source);
}

function looksLikeTailwindSnippet(html: string) {
  const source = String(html || "");
  // Heuristic: common utility prefixes. Keep it intentionally broad so designers don't have to care.
  return /\b(?:flex|grid|gap|p|px|py|m|mx|my|w|h|min-h|min-w|max-w|max-h|rounded|border|shadow|text|bg|from|to|via|items|justify|absolute|relative|fixed|inset)-/i.test(
    source
  );
}

function detectFontClasses(html: string) {
  const found = new Set<string>();
  const source = String(html || "");
  for (const key of Object.keys(FONT_MAP)) {
    if (new RegExp(`\\b${key}\\b`).test(source)) found.add(key);
  }
  return Array.from(found);
}

function buildFontsHead(html: string) {
  const classes = detectFontClasses(html);
  if (!classes.length) return "";

  const links = classes
    .map((key) => {
      const def = FONT_MAP[key];
      return `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=${def.google}&display=swap" />`;
    })
    .join("\n");

  const styles = classes
    .map((key) => {
      const def = FONT_MAP[key];
      return `.${key} { font-family: '${def.family}', sans-serif !important; }`;
    })
    .join("\n");

  return `${links}\n<style>${styles}</style>`;
}

function shouldCenterSnippetPreview(html: string) {
  const source = String(html || "");
  if (!source.trim()) return false;
  if (/<html[\s>]/i.test(source)) return false;

  // Treat clearly page-level structures as full layouts (not centered).
  if (/<(?:main|header|nav|footer)\b/i.test(source)) return false;
  if (/\b(min-h-screen|h-screen|w-screen|inset-0)\b/i.test(source)) return false;
  if (/\bposition\s*:\s*fixed\b/i.test(source)) return false;

  const sectionLikeCount = (source.match(/<(?:section|article|aside)\b/gi) || []).length;
  if (sectionLikeCount >= 2) return false;

  // Most atomic components/snippets are small and should be showcased centered.
  return source.length <= 6000;
}

function getReadableForeground(background: string) {
  const normalized = background.replace(/^#/, "").trim();
  if (!/^[0-9a-fA-F]{6}$/.test(normalized)) return "#ffffff";

  const red = Number.parseInt(normalized.slice(0, 2), 16);
  const green = Number.parseInt(normalized.slice(2, 4), 16);
  const blue = Number.parseInt(normalized.slice(4, 6), 16);
  const luminance = (0.2126 * red + 0.7152 * green + 0.0722 * blue) / 255;
  return luminance > 0.55 ? "#111111" : "#ffffff";
}

export function buildComponentSrcDoc(
  component: Pick<ComponentDetail, "code" | "background"> & { stage?: PreviewStage }
) {
  const rawCode = String(component.code || "");
  const stage = component.stage || "custom";
  const background = String(component.background || "").replace(/^#/, "").trim();
  const customBg = /^[0-9a-fA-F]{6}$/.test(background) ? `#${background}` : "#0b0b0b";
  const bg = stage === "dark" ? "#0b0b0b" : customBg;
  const fg = stage === "dark" ? "#ffffff" : getReadableForeground(customBg);
  const fontsHead = buildFontsHead(rawCode);

  // UnicornStudio embeds are typically used as backgrounds and often ship with `-z-10` classes.
  // In an isolated iframe preview, negative z-index can place the canvas behind the page background.
  // Wrap + scope a small CSS override so the embed reliably renders without requiring users to edit the snippet.
  const code = isUnicornStudioEmbed(rawCode)
    ? `<div class="aether-unicorn-wrapper">${rawCode}</div>`
    : rawCode;

  // If the user pasted a full document, keep it (but still layer in fonts + a background fallback).
  if (/<html[\s>]/i.test(code)) {
    const tailwindHead = !hasTailwindCdn(code) && looksLikeTailwindSnippet(code)
      ? `<script src="https://cdn.tailwindcss.com"></script>`
      : "";
    const injection = `${tailwindHead}\n${fontsHead}\n<style>html,body{background:${bg};color:${fg};}</style>`;
    if (/<\/head>/i.test(code)) return code.replace(/<\/head>/i, `${injection}\n</head>`);
    return `${injection}\n${code}`;
  }

  const centered = shouldCenterSnippetPreview(rawCode);

  // Snippet: wrap it so Tailwind classes render via CDN (Badger-style snippets assume Tailwind).
  // This requires network at runtime but keeps uploads designer-friendly.
  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <script src="https://cdn.tailwindcss.com"></script>
    ${fontsHead}
    <style>
      html, body { height: 100%; background: ${bg}; }
      body { margin: 0; color: ${fg}; }
      .aether-unicorn-wrapper { position: fixed; inset: 0; width: 100vw; height: 100vh; overflow: hidden; }
      /* Common Tailwind negative z-index utilities used for background effects. */
      .aether-unicorn-wrapper .\\-z-10,
      .aether-unicorn-wrapper .\\-z-20,
      .aether-unicorn-wrapper .\\-z-30,
      .aether-unicorn-wrapper .\\-z-40,
      .aether-unicorn-wrapper .\\-z-50,
      .aether-unicorn-wrapper .z-\\[-1\\],
      .aether-unicorn-wrapper .z-\\[-2\\],
      .aether-unicorn-wrapper .z-\\[-10\\],
      .aether-unicorn-wrapper .z-\\[-20\\],
      .aether-unicorn-wrapper .z-\\[-50\\] { z-index: 0 !important; }
    </style>
  </head>
  <body class="${centered ? "min-h-screen flex items-center justify-center" : "min-h-screen"}">
    ${centered ? `<div class="w-full max-w-3xl flex items-center justify-center">${code}</div>` : code}
  </body>
</html>`;
}
