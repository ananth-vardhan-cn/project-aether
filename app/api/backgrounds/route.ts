import { NextResponse } from "next/server";
import { DEFAULT_BACKGROUND_PRESETS, previewClassNameForSeed } from "@/lib/background-presets";
import { listBackgroundComponentsForPresets } from "@/lib/components-supabase";

export const dynamic = "force-dynamic";

export async function GET() {
  const backgroundItems = await listBackgroundComponentsForPresets();

  const base = DEFAULT_BACKGROUND_PRESETS.map((preset) => ({
    ...preset,
  }));

  const fromComponents = backgroundItems.map((entry) => {
    const thumbnailUrl = entry.thumbnailFile
      ? `/api/components/${encodeURIComponent(entry.slug)}/thumb`
      : undefined;
    if (entry.kind === "video") {
      return {
        id: `component-${entry.slug}`,
        title: entry.title,
        kind: "video" as const,
        url: `/api/components/${encodeURIComponent(entry.slug)}/video`,
        pro: Boolean(entry.premium),
        thumbnailUrl,
      };
    }

    return {
      id: `component-${entry.slug}`,
      title: entry.title,
      kind: "unicornstudio" as const,
      projectId: entry.unicornstudioProjectId,
      pro: Boolean(entry.premium),
      alphaMask: 80,
      previewClassName: previewClassNameForSeed(entry.unicornstudioProjectId),
      thumbnailUrl,
    };
  });

  return NextResponse.json({
    items: [...base, ...fromComponents],
  });
}
