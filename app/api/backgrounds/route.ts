import { NextResponse } from "next/server";
import { DEFAULT_BACKGROUND_PRESETS, extractUnicornStudioProjectId, previewClassNameForSeed } from "@/lib/background-presets";
import { getComponentBySlug, listComponents } from "@/lib/components-storage";

export const dynamic = "force-dynamic";

export async function GET() {
  const items = await listComponents();
  const backgroundItems = items.filter((item) => item.category === "background");

  const base = DEFAULT_BACKGROUND_PRESETS.map((preset) => ({
    ...preset,
  }));

  const fromComponents = [];
  for (const entry of backgroundItems) {
    const detail = await getComponentBySlug(entry.slug);
    if (!detail) continue;
    const projectId = extractUnicornStudioProjectId(detail.code);
    if (!projectId) continue;

    fromComponents.push({
      id: `component-${detail.slug}`,
      title: detail.title,
      kind: "unicornstudio" as const,
      projectId,
      pro: Boolean(detail.premium),
      alphaMask: 80,
      previewClassName: previewClassNameForSeed(projectId),
      thumbnailUrl: detail.thumbnailFile ? `/api/components/${encodeURIComponent(detail.slug)}/thumb` : undefined,
    });
  }

  return NextResponse.json({
    items: [...base, ...fromComponents],
  });
}
