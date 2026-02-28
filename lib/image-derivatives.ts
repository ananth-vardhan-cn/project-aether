import "server-only";

export type CardThumbOptions = {
  width?: number;
  height?: number;
  quality?: number;
  fit?: "cover" | "contain";
};

const DEFAULT_WIDTH = 600;
const DEFAULT_HEIGHT = 375; // 16:10
const DEFAULT_QUALITY = 78;

export async function encodeCardThumbWebp(
  bytes: Buffer,
  options?: CardThumbOptions
): Promise<Buffer> {
  const width = Math.max(1, Math.floor(options?.width ?? DEFAULT_WIDTH));
  const height = Math.max(1, Math.floor(options?.height ?? DEFAULT_HEIGHT));
  const quality = Math.min(95, Math.max(40, Math.floor(options?.quality ?? DEFAULT_QUALITY)));
  const fit = options?.fit ?? "cover";

  const sharp = (await import("sharp")).default;
  return sharp(bytes, { animated: false })
    .rotate()
    .resize({
      width,
      height,
      fit,
      // When using contain, preserve the full image and let the UI handle the fill.
      background: fit === "contain" ? { r: 0, g: 0, b: 0, alpha: 0 } : undefined,
    })
    .webp({ quality })
    .toBuffer();
}
