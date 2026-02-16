import type { CSSProperties } from "react";
import { DESIGN_BRIDGE_SOURCE } from "./designBridge";
import type { PreviewPipelineConfig } from "./previewPipeline";

export function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function lineNumberForIndex(text: string, index: number) {
  if (index <= 0) return 1;
  let line = 1;
  for (let i = 0; i < index && i < text.length; i += 1) {
    if (text.charCodeAt(i) === 10) line += 1;
  }
  return line;
}

export function startTagIndexForAttributeIndex(text: string, attributeIndex: number) {
  if (attributeIndex <= 0) return 0;
  const lastClose = text.lastIndexOf(">", attributeIndex);
  let searchFrom = attributeIndex;
  while (searchFrom >= 0) {
    const candidate = text.lastIndexOf("<", searchFrom);
    if (candidate === -1) return 0;
    if (candidate > lastClose) return candidate;
    searchFrom = candidate - 1;
  }
  return 0;
}

export function generateBridgeToken() {
  if (typeof crypto?.randomUUID === "function") return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(16).slice(2)}-${Math.random().toString(16).slice(2)}`;
}

export function stripStudioAttributesFromFragment(html: string, config: PreviewPipelineConfig) {
  const fragment = (html ?? "").trim();
  if (!fragment) return "";
  const doc = new DOMParser().parseFromString(
    `<!doctype html><html><head><meta charset="utf-8"></head><body><div id="__aether_fragment__">${fragment}</div></body></html>`,
    "text/html"
  );
  const root = doc.getElementById("__aether_fragment__");
  if (!root) return fragment;
  root.querySelectorAll(`link[${config.inlineOrigHrefAttr}]`).forEach((node) => {
    const link = node as HTMLLinkElement;
    const original = link.getAttribute(config.inlineOrigHrefAttr);
    if (original != null) link.setAttribute("href", original);
    link.removeAttribute(config.inlineOrigHrefAttr);
  });
  root.querySelectorAll(`script[${config.inlineOrigSrcAttr}]`).forEach((node) => {
    const script = node as HTMLScriptElement;
    const original = script.getAttribute(config.inlineOrigSrcAttr);
    if (original != null) script.setAttribute("src", original);
    script.removeAttribute(config.inlineOrigSrcAttr);
  });
  root.querySelectorAll(`[${config.injectAttr}]`).forEach((node) => node.remove());
  root.querySelectorAll(`[${config.idAttr}]`).forEach((node) => node.removeAttribute(config.idAttr));
  root.querySelectorAll(`[${config.selectedAttr}]`).forEach((node) => node.removeAttribute(config.selectedAttr));
  root.querySelectorAll(`[${config.hoverAttr}]`).forEach((node) => node.removeAttribute(config.hoverAttr));
  return root.innerHTML.trim();
}

export const BRIDGE_SOURCE = DESIGN_BRIDGE_SOURCE;
export const INJECT_ATTR = "data-aether-studio-injected";
export const ID_ATTR = "data-aether-studio-id";
export const SELECTED_ATTR = "data-aether-studio-selected";
export const HOVER_ATTR = "data-aether-studio-hover";
export const INLINE_ORIG_HREF_ATTR = "data-aether-studio-inline-orig-href";
export const INLINE_ORIG_SRC_ATTR = "data-aether-studio-inline-orig-src";

export const PREVIEW_PIPELINE_CONFIG: PreviewPipelineConfig = {
  injectAttr: INJECT_ATTR,
  idAttr: ID_ATTR,
  selectedAttr: SELECTED_ATTR,
  hoverAttr: HOVER_ATTR,
  inlineOrigHrefAttr: INLINE_ORIG_HREF_ATTR,
  inlineOrigSrcAttr: INLINE_ORIG_SRC_ATTR,
};

export const PREVIEW_ZOOM_STORAGE_KEY = "aether:previewZoom";
const PREVIEW_ZOOM_MIN = 0.25;
const PREVIEW_ZOOM_MAX = 1;
export const PREVIEW_ZOOM_OPTIONS = [0.25, 0.5, 0.75, 1] as const;

export function clampPreviewZoom(value: number) {
  if (!Number.isFinite(value)) return 1;
  return Math.min(PREVIEW_ZOOM_MAX, Math.max(PREVIEW_ZOOM_MIN, value));
}

type TransitionAxis = "x" | "y";
type TransitionDirection = 1 | -1;
type ResolvedTransitionType = {
  base: "instant" | "fade" | "slide" | "scale" | "wipe" | "blur" | "push";
  axis: TransitionAxis;
  direction: TransitionDirection;
};

export function parseTransitionType(rawType: string): ResolvedTransitionType {
  const normalized = String(rawType || "").trim().toLowerCase();
  const isLeft = normalized.includes("left");
  const isRight = normalized.includes("right");
  const isUp = normalized.includes("up");
  const axis: TransitionAxis = isLeft || isRight ? "x" : "y";
  const direction: TransitionDirection = isLeft || isUp ? -1 : 1;

  if (normalized.startsWith("slide")) return { base: "slide", axis, direction };
  if (normalized.startsWith("scale")) return { base: "scale", axis, direction };
  if (normalized.startsWith("wipe")) return { base: "wipe", axis, direction };
  if (normalized.startsWith("blur")) return { base: "blur", axis, direction };
  if (normalized.startsWith("push")) return { base: "push", axis, direction };
  if (normalized.startsWith("fade")) return { base: "fade", axis: "y", direction: 1 };
  return { base: "instant", axis: "y", direction: 1 };
}

export function parseNonNegativeInt(value: string, fallback: number) {
  const parsed = Number.parseInt(String(value || "").trim(), 10);
  if (!Number.isFinite(parsed) || Number.isNaN(parsed)) return fallback;
  return Math.max(0, parsed);
}

export function toCssEasing(easing: string) {
  const normalized = String(easing || "").trim().toLowerCase();
  if (normalized === "ease in") return "ease-in";
  if (normalized === "ease out") return "ease-out";
  if (normalized === "linear") return "linear";
  return "ease-in-out";
}

export function getTransitionStartStyle(type: ResolvedTransitionType, distancePx: number): CSSProperties {
  const offset = Math.max(0, distancePx) * type.direction;

  if (type.base === "instant") return {};
  if (type.base === "fade") return { opacity: 0 };
  if (type.base === "slide") {
    return type.axis === "x"
      ? { opacity: 0, transform: `translateX(${offset}px)` }
      : { opacity: 0, transform: `translateY(${offset}px)` };
  }
  if (type.base === "scale") {
    return type.axis === "x"
      ? { opacity: 0, transform: `translateX(${offset}px) scale(0.95)` }
      : { opacity: 0, transform: `translateY(${offset}px) scale(0.95)` };
  }
  if (type.base === "wipe") {
    if (type.axis === "x") {
      return { opacity: 0.2, clipPath: type.direction === -1 ? "inset(0 0 0 100%)" : "inset(0 100% 0 0)" };
    }
    return { opacity: 0.2, clipPath: type.direction === -1 ? "inset(100% 0 0 0)" : "inset(0 0 100% 0)" };
  }
  if (type.base === "blur") {
    return type.axis === "x"
      ? { opacity: 0, filter: "blur(12px)", transform: `translateX(${offset}px)` }
      : { opacity: 0, filter: "blur(12px)", transform: `translateY(${offset}px)` };
  }
  if (type.base === "push") {
    return type.axis === "x"
      ? { opacity: 0, transform: `translateX(${offset * 1.4}px)` }
      : { opacity: 0, transform: `translateY(${offset * 1.4}px)` };
  }
  return {};
}

export function buildFigmaImportScript(data: Record<string, unknown>) {
  const serialized = JSON.stringify(data);
  return `(() => {
  const payload = ${serialized};
  const message = { pluginMessage: { type: "import", data: payload } };
  const targets = [window.parent, window.top, window];
  const targetOrigins = [window.location.origin, "null"];
  let sent = false;
  for (const target of targets) {
    if (!target || typeof target.postMessage !== "function") continue;
    for (const origin of targetOrigins) {
      try {
        target.postMessage(message, origin);
        sent = true;
      } catch {}
    }
  }
  if (sent) {
    console.log("Figma import payload sent.");
    console.log("If nothing imports, open the HTML to Figma plugin UI and run this script there.");
  } else {
    console.warn("Unable to reach plugin host. Run this script in the HTML to Figma plugin UI console.");
  }
})();`;
}
