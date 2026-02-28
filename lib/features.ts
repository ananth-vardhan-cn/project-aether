// UI feature flags (default hidden).
// Keep logic/code paths intact; only hide the entry points from the UI.

export const SHOW_CMS_UI = process.env.NEXT_PUBLIC_SHOW_CMS_UI === "true";
export const SHOW_FIGMA_EXPORT_UI =
  process.env.NEXT_PUBLIC_SHOW_FIGMA_EXPORT_UI === "true";

