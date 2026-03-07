import "server-only";

import path from "node:path";

import { ensureHtmlDocument } from "@/aether/lib/htmlDocument";
import { normalizePageSlug, normalizeProjectFilePath, pageSlugToFileName } from "@/lib/page-path";
import { getSupabaseAdminClient, requireSupabaseUser } from "@/lib/supabase-admin";

type ProjectFile = {
  name: string;
  content: string;
  type: string;
};

type ProjectRow = {
  id: string;
  user_id: string;
  name: string;
  files: ProjectFile[];
  preview_code: string | null;
};

type ProjectPageRow = {
  page_slug: string;
  code: string | null;
};

type AuthorizedProject = {
  project: ProjectRow;
  pages: ProjectPageRow[];
};

type CoverPagePayload = {
  pageSlug: string;
  fileName: string;
  html: string;
  title: string;
};

function asString(value: unknown) {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

function getInternalPreviewToken() {
  return String(
    process.env.AETHER_PREVIEW_CAPTURE_TOKEN
    || process.env.AETHER_INTERNAL_JOB_TOKEN
    || process.env.AETHER_WORKER_TOKEN
    || "",
  ).trim();
}

function isAuthorizedInternalRequest(request: Request) {
  const expected = getInternalPreviewToken();
  if (!expected) return false;
  const provided = String(
    request.headers.get("x-aether-preview-token")
    || request.headers.get("x-aether-job-token")
    || "",
  ).trim();
  return Boolean(provided) && provided === expected;
}

async function assertProjectAccess(request: Request, project: ProjectRow) {
  if (isAuthorizedInternalRequest(request)) return;
  const user = await requireSupabaseUser(request);
  if (asString(project.user_id).trim() !== user.id) {
    throw new Error("Unauthorized.");
  }
}

function normalizeProjectFiles(raw: unknown): ProjectFile[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((entry) => {
      const row = (entry || {}) as Record<string, unknown>;
      const name = normalizeProjectFilePath(asString(row.name));
      if (!name) return null;
      return {
        name,
        content: asString(row.content),
        type: asString(row.type || "html").trim().toLowerCase() || "html",
      } satisfies ProjectFile;
    })
    .filter((entry): entry is ProjectFile => Boolean(entry));
}

function pickProjectFile(files: ProjectFile[], filePath: string) {
  const normalizedPath = normalizeProjectFilePath(filePath);
  if (!normalizedPath) return null;
  return files.find((file) => normalizeProjectFilePath(file.name) === normalizedPath) || null;
}

function buildCaptureDocument(args: {
  html: string;
  assetBaseHref: string;
  title: string;
}) {
  const source = ensureHtmlDocument(args.html || "");
  const injection = [
    `<base href="${args.assetBaseHref}">`,
    `<title>${escapeHtml(args.title)}</title>`,
    `<meta name="viewport" content="width=device-width, initial-scale=1">`,
    `<style data-aether-capture="1">`,
    `html,body{margin:0!important;padding:0!important;overflow:auto!important;scrollbar-width:none;}`,
    `body::-webkit-scrollbar{display:none;}`,
    `*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important;}`,
    `[data-aether-inline-inject],[data-aether-inline-selected],[data-aether-inline-hover]{display:none!important;}`,
    `</style>`,
  ].join("");

  if (/<head[\s>]/i.test(source)) {
    return source.replace(/<head([^>]*)>/i, `<head$1>${injection}`);
  }
  if (/<html[\s>]/i.test(source)) {
    return source.replace(/<html([^>]*)>/i, `<html$1><head>${injection}</head>`);
  }
  return `<!doctype html><html><head>${injection}</head><body>${source}</body></html>`;
}

function escapeHtml(value: string) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function getProjectFileContentType(filePath: string) {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case ".html":
    case ".htm":
      return "text/html; charset=utf-8";
    case ".css":
      return "text/css; charset=utf-8";
    case ".js":
    case ".mjs":
      return "text/javascript; charset=utf-8";
    case ".json":
      return "application/json; charset=utf-8";
    case ".svg":
      return "image/svg+xml";
    case ".png":
      return "image/png";
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".gif":
      return "image/gif";
    case ".webp":
      return "image/webp";
    case ".woff":
      return "font/woff";
    case ".woff2":
      return "font/woff2";
    case ".ttf":
      return "font/ttf";
    case ".ico":
      return "image/x-icon";
    default:
      return "application/octet-stream";
  }
}

export async function loadAuthorizedProjectForCover(
  request: Request,
  projectIdInput: string,
): Promise<AuthorizedProject> {
  const admin = getSupabaseAdminClient();
  const projectId = asString(projectIdInput).trim();
  if (!projectId) throw new Error("Project id is required.");

  const { data: projectData, error: projectError } = await admin
    .from("projects")
    .select("id,user_id,name,files,preview_code")
    .eq("id", projectId)
    .maybeSingle();
  if (projectError) throw projectError;
  if (!projectData) throw new Error("Project not found.");

  const project = {
    id: asString((projectData as Record<string, unknown>).id),
    user_id: asString((projectData as Record<string, unknown>).user_id),
    name: asString((projectData as Record<string, unknown>).name) || "Untitled Project",
    files: normalizeProjectFiles((projectData as Record<string, unknown>).files),
    preview_code: asString((projectData as Record<string, unknown>).preview_code) || null,
  } satisfies ProjectRow;

  await assertProjectAccess(request, project);

  const { data: pageData, error: pageError } = await admin
    .from("project_pages")
    .select("page_slug,code")
    .eq("project_id", projectId)
    .order("sort_order", { ascending: true })
    .order("updated_at", { ascending: false });
  if (pageError) throw pageError;

  const pages = Array.isArray(pageData)
    ? (pageData as Array<Record<string, unknown>>).map((row) => ({
        page_slug: normalizePageSlug(asString(row.page_slug || "home")),
        code: asString(row.code) || null,
      }))
    : [];

  return { project, pages };
}

export function resolveProjectCoverPage(
  authorizedProject: AuthorizedProject,
  pageSlugInput: string,
  requestUrl: URL,
): CoverPagePayload {
  const pageSlug = normalizePageSlug(pageSlugInput || "home");
  const fileName = pageSlugToFileName(pageSlug);
  const filePath = normalizeProjectFilePath(fileName);
  const pageRow = authorizedProject.pages.find((page) => page.page_slug === pageSlug) || null;
  const matchedFile = pickProjectFile(authorizedProject.project.files, filePath);

  const rawHtml =
    asString(pageRow?.code || "").trim()
    || asString(matchedFile?.content || "").trim()
    || (pageSlug === "home" ? asString(authorizedProject.project.preview_code || "").trim() : "");

  if (!rawHtml) {
    throw new Error("Project page HTML is unavailable.");
  }

  const assetsUrl = new URL(
    `/api/projects/${encodeURIComponent(authorizedProject.project.id)}/cover/assets/`,
    requestUrl.origin,
  );
  const fileDir = path.posix.dirname(filePath);
  if (fileDir && fileDir !== ".") {
    assetsUrl.pathname = `${assetsUrl.pathname}${fileDir.replace(/^\/+|\/+$/g, "")}/`;
  }

  const html = buildCaptureDocument({
    html: rawHtml,
    assetBaseHref: assetsUrl.toString(),
    title: `${authorizedProject.project.name} - ${pageSlug}`,
  });

  return {
    pageSlug,
    fileName: filePath,
    html,
    title: authorizedProject.project.name,
  };
}

export function resolveProjectAssetFile(authorizedProject: AuthorizedProject, filePathInput: string) {
  const normalizedPath = normalizeProjectFilePath(filePathInput);
  if (!normalizedPath) return null;
  return pickProjectFile(authorizedProject.project.files, normalizedPath);
}
