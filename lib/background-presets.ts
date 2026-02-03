export type BackgroundKind = "unicornstudio" | "video" | "image";

export type BackgroundPreset = {
  id: string;
  title: string;
  kind: BackgroundKind;
  // `unicornstudio` uses `projectId`; `video`/`image` use `url`.
  projectId?: string;
  url?: string;
  // Optional attribution (used for Unsplash and similar sources).
  creditName?: string;
  creditUrl?: string;
  creditImageUrl?: string;
  pro?: boolean;
  alphaMask?: number; // 0-100; used to fade the background vertically
  previewClassName?: string; // Tailwind classes for card thumbnail
  thumbnailUrl?: string; // generated/static image URL for cards
};

export const DEFAULT_BACKGROUND_PRESETS: BackgroundPreset[] = [
  {
    id: "unicornstudio-badger-violet-orbit",
    title: "UnicornStudio Orbit",
    kind: "unicornstudio",
    projectId: "bmaMERjX2VZDtPrh4Zwx",
    pro: true,
    alphaMask: 80,
    previewClassName:
      "bg-[radial-gradient(circle_at_30%_30%,rgba(168,85,247,0.9),rgba(0,0,0,0)_55%),radial-gradient(circle_at_70%_40%,rgba(59,130,246,0.65),rgba(0,0,0,0)_52%),radial-gradient(circle_at_50%_85%,rgba(236,72,153,0.45),rgba(0,0,0,0)_60%)]",
  },
];

export function extractUnicornStudioProjectId(code: string) {
  const source = String(code || "");
  const match = /data-us-project=(['"])([^'"]+)\1/i.exec(source);
  return match?.[2] || null;
}

function hashStringToInt(value: string) {
  // Small, stable hash for deterministic previews.
  let hash = 5381;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash * 33) ^ value.charCodeAt(i);
  }
  return hash >>> 0;
}

const PREVIEW_COLORS = [
  "rgba(168,85,247,0.9)", // violet
  "rgba(59,130,246,0.75)", // blue
  "rgba(236,72,153,0.6)", // pink
  "rgba(16,185,129,0.55)", // emerald
  "rgba(245,158,11,0.55)", // amber
  "rgba(14,165,233,0.7)", // sky
  "rgba(99,102,241,0.75)", // indigo
  "rgba(244,63,94,0.55)", // rose
];

export function previewClassNameForSeed(seed: string) {
  const h = hashStringToInt(seed || "seed");
  const pick = (offset: number) => PREVIEW_COLORS[(h + offset) % PREVIEW_COLORS.length];
  const a = pick(0);
  const b = pick(3);
  const c = pick(5);
  return `bg-[radial-gradient(circle_at_30%_30%,${a},rgba(0,0,0,0)_55%),radial-gradient(circle_at_70%_40%,${b},rgba(0,0,0,0)_52%),radial-gradient(circle_at_50%_85%,${c},rgba(0,0,0,0)_60%)]`;
}
