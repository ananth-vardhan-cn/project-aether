import path from "path";
import AdmZip from "adm-zip";
import { NextResponse } from "next/server";
import fs from "fs/promises";
import {
  buildManifest,
  ensureMarketplaceStorage,
  getManifestPath,
  getMediaDir,
  getTemplateDir,
  getZipPath,
  readMarketplaceIndex,
  slugifyTemplateName,
  writeMarketplaceIndex,
  createUniqueSlug,
} from "@/lib/marketplace-storage";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const items = await readMarketplaceIndex();
  const sorted = [...items].sort(
    (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
  );
  return NextResponse.json(
    { items: sorted },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(request: Request) {
  await ensureMarketplaceStorage();
  const formData = await request.formData();
  const file = formData.get("file");
  const cover = formData.get("cover");
  const screenshots = formData.getAll("screenshots");
  const nameInput = formData.get("name")?.toString() ?? "";
  const description = formData.get("description")?.toString() ?? "";
  const author = formData.get("author")?.toString().trim() ?? "";

  if (!file || typeof file === "string") {
    return NextResponse.json(
      { error: "Missing file." },
      { status: 400 }
    );
  }

  if (!cover || typeof cover === "string") {
    return NextResponse.json(
      { error: "Cover image is required." },
      { status: 400 }
    );
  }

  const fileName = file.name;
  const lowerName = fileName.toLowerCase();
  const isZip = lowerName.endsWith(".zip");
  const isHtml = lowerName.endsWith(".html") || lowerName.endsWith(".htm");

  if (!isZip && !isHtml) {
    return NextResponse.json(
      { error: "Only .zip packs or single .html files are supported." },
      { status: 400 }
    );
  }

  const baseName =
    nameInput.trim() || fileName.replace(/\.(zip|html?|htm)$/i, "").trim();
  const slugBase = slugifyTemplateName(baseName) || "template";
  const slug = await createUniqueSlug(slugBase);
  const templateDir = getTemplateDir(slug);
  await fs.mkdir(templateDir, { recursive: true });

  const mediaDir = getMediaDir(slug);
  await fs.mkdir(mediaDir, { recursive: true });

  const buffer = Buffer.from(await file.arrayBuffer());

  if (isZip) {
    await fs.writeFile(getZipPath(slug), buffer);
  }

  if (isZip) {
    const zip = new AdmZip(buffer);
    const entries = zip.getEntries();

    const safeEntries = entries
      .filter((entry) => !entry.isDirectory)
      .map((entry) => entry.entryName.replace(/\\/g, "/"))
      .filter((name) => name && !name.startsWith("/") && !name.includes(".."))
      .filter((name) => !name.startsWith("__MACOSX"));

    // If the zip has a single top-level directory, strip it.
    const topLevel = new Set(safeEntries.map((name) => name.split("/")[0]).filter(Boolean));
    const stripPrefix = topLevel.size === 1 && !safeEntries.some((name) => !name.includes("/"))
      ? `${Array.from(topLevel)[0]}/`
      : null;

    const isIgnoredPath = (normalized: string) => {
      if (!normalized) return true;
      if (normalized.startsWith(".git/")) return true;
      if (normalized.includes("/.git/")) return true;
      if (normalized.startsWith("node_modules/")) return true;
      if (normalized.includes("/node_modules/")) return true;
      if (normalized.startsWith(".DS_Store")) return true;
      return false;
    };

    for (const entry of entries) {
      if (entry.isDirectory) continue;
      let normalized = entry.entryName.replace(/\\/g, "/");
      if (!normalized || normalized.startsWith("/") || normalized.includes("..")) continue;
      if (normalized.startsWith("__MACOSX")) continue;
      if (stripPrefix && normalized.startsWith(stripPrefix)) {
        normalized = normalized.slice(stripPrefix.length);
      }
      if (isIgnoredPath(normalized)) continue;

      const absoluteTarget = path.join(templateDir, normalized);
      await fs.mkdir(path.dirname(absoluteTarget), { recursive: true });
      await fs.writeFile(absoluteTarget, entry.getData());
    }
  } else {
    // Single-file upload: persist as index.html and also generate a zip for downloads.
    const htmlTarget = path.join(templateDir, "index.html");
    await fs.writeFile(htmlTarget, buffer);

    const zip = new AdmZip();
    zip.addFile("index.html", buffer);
    await fs.writeFile(getZipPath(slug), zip.toBuffer());
  }

  const coverExt = getImageExtension(cover);
  if (!coverExt) {
    return NextResponse.json(
      { error: "Cover image must be PNG, JPG, WEBP, or GIF." },
      { status: 400 }
    );
  }
  const coverFileName = `cover${coverExt}`;
  await fs.writeFile(
    path.join(mediaDir, coverFileName),
    Buffer.from(await cover.arrayBuffer())
  );

  const screenshotFiles = screenshots
    .filter((entry): entry is File => entry instanceof File)
    .slice(0, 2);
  const screenshotNames: string[] = [];
  for (let index = 0; index < screenshotFiles.length; index += 1) {
    const shot = screenshotFiles[index];
    const ext = getImageExtension(shot);
    if (!ext) continue;
    const shotName = `shot-${index + 1}${ext}`;
    await fs.writeFile(
      path.join(mediaDir, shotName),
      Buffer.from(await shot.arrayBuffer())
    );
    screenshotNames.push(shotName);
  }

  const manifest = await buildManifest(slug, templateDir);
  await fs.writeFile(
    getManifestPath(slug),
    JSON.stringify(manifest, null, 2)
  );

  const sizeBytes = manifest.files.reduce((sum, file) => sum + file.size, 0);
  const nowIso = new Date().toISOString();
  const item = {
    id: `tpl-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    slug,
    name: baseName,
    description: description.trim() || undefined,
    author: author || undefined,
    createdAt: nowIso,
    updatedAt: nowIso,
    fileCount: manifest.files.length,
    sizeBytes,
    entryPath: manifest.entryPath,
    coverImage: coverFileName,
    screenshots: screenshotNames.length ? screenshotNames : undefined,
  };

  const items = await readMarketplaceIndex();
  await writeMarketplaceIndex([item, ...items]);

  return NextResponse.json({ item });
}

function getImageExtension(file: File) {
  const fromName = path.extname(file.name).toLowerCase();
  if (fromName && isAllowedImageExtension(fromName)) return fromName;
  switch (file.type) {
    case "image/png":
      return ".png";
    case "image/jpeg":
      return ".jpg";
    case "image/webp":
      return ".webp";
    case "image/gif":
      return ".gif";
    default:
      return null;
  }
}

function isAllowedImageExtension(extension: string) {
  return [".png", ".jpg", ".jpeg", ".webp", ".gif"].includes(extension);
}
