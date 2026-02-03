import path from "path";
import { existsSync } from "fs";
import fs from "fs/promises";
import type { ComponentCategory, ComponentDetail, ComponentSummary } from "@/lib/components-types";

const STORAGE_ROOT = path.join(process.cwd(), ".marketplace");
const COMPONENTS_DIR = path.join(STORAGE_ROOT, "components");
const INDEX_PATH = path.join(STORAGE_ROOT, "components-index.json");

async function ensureComponentsStorage() {
  await fs.mkdir(COMPONENTS_DIR, { recursive: true });
  if (!existsSync(INDEX_PATH)) {
    await fs.writeFile(INDEX_PATH, JSON.stringify([], null, 2));
  }
}

function getComponentDir(slug: string) {
  return path.join(COMPONENTS_DIR, slug);
}

function getComponentMetaPath(slug: string) {
  return path.join(getComponentDir(slug), "meta.json");
}

function getComponentCodePath(slug: string) {
  return path.join(getComponentDir(slug), "code.html");
}

function slugifyComponentTitle(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

async function readIndex(): Promise<ComponentSummary[]> {
  await ensureComponentsStorage();
  const raw = await fs.readFile(INDEX_PATH, "utf-8");
  try {
    const parsed = JSON.parse(raw) as ComponentSummary[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeIndex(items: ComponentSummary[]) {
  await ensureComponentsStorage();
  await fs.writeFile(INDEX_PATH, JSON.stringify(items, null, 2));
}

export async function listComponents(): Promise<ComponentSummary[]> {
  return await readIndex();
}

export async function getComponentBySlug(slug: string): Promise<ComponentDetail | null> {
  const items = await readIndex();
  const meta = items.find((item) => item.slug === slug);
  if (!meta) return null;

  const codePath = getComponentCodePath(slug);
  if (!existsSync(codePath)) return null;
  const code = await fs.readFile(codePath, "utf-8");
  return { ...meta, code };
}

export async function createComponent(input: {
  title: string;
  description?: string;
  tags?: string[];
  category?: ComponentCategory;
  code: string;
  premium?: boolean;
  background?: string;
  thumbnail?: { fileName: string; bytes: Buffer } | null;
}): Promise<ComponentDetail> {
  await ensureComponentsStorage();

  const title = String(input.title || "").trim();
  if (!title) throw new Error("Title is required.");
  const code = String(input.code || "");
  if (!code.trim()) throw new Error("Code is required.");

  const description = String(input.description || "").trim();
  const tags = Array.isArray(input.tags)
    ? input.tags.map((t) => String(t).toLowerCase().trim()).filter(Boolean).slice(0, 20)
    : [];
  const category = (input.category || "other") as ComponentCategory;
  const premium = Boolean(input.premium);
  const background = String(input.background || "").replace(/^#/, "").trim().toLowerCase() || undefined;
  const thumbnail = input.thumbnail ?? null;
  if (!thumbnail?.bytes?.length) throw new Error("Thumbnail image is required.");

  const id = typeof crypto?.randomUUID === "function"
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;

  const baseSlug = slugifyComponentTitle(title) || id.slice(0, 8);
  const existing = new Set((await readIndex()).map((item) => item.slug));
  let slug = baseSlug;
  let counter = 2;
  while (existing.has(slug)) {
    slug = `${baseSlug}-${counter}`;
    counter += 1;
  }

  const now = new Date().toISOString();
  const entry: ComponentSummary = {
    id,
    slug,
    title,
    description,
    tags,
    category,
    premium,
    background,
    thumbnailFile: thumbnail?.fileName || undefined,
    createdAt: now,
    updatedAt: now,
  };

  const dir = getComponentDir(slug);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(getComponentMetaPath(slug), JSON.stringify(entry, null, 2), "utf-8");
  await fs.writeFile(getComponentCodePath(slug), code, "utf-8");
  if (thumbnail?.bytes?.length && thumbnail.fileName) {
    await fs.writeFile(path.join(dir, thumbnail.fileName), thumbnail.bytes);
  }

  const nextIndex = [entry, ...(await readIndex())];
  await writeIndex(nextIndex);

  return { ...entry, code };
}
