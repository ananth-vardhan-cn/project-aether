import { slugify } from "@/lib/slugify";

export const PROJECT_SITE_ACCESS_MODES = ["public", "unlisted", "private"] as const;
export type ProjectSiteAccessMode = (typeof PROJECT_SITE_ACCESS_MODES)[number];

export const PROJECT_SITE_DEPLOYMENT_STATUSES = [
  "pending",
  "building",
  "live",
  "failed",
] as const;
export type ProjectSiteDeploymentStatus =
  (typeof PROJECT_SITE_DEPLOYMENT_STATUSES)[number];

export const PROJECT_SITE_ROUTE_PREFIX = "/sites";
export const PROJECT_SITE_PRIVATE_KEY_PARAM = "key";

export type ProjectSiteSeoEntry = {
  title?: string;
  keywords?: string;
  description?: string;
  faviconPath?: string;
};

export type ProjectSiteFileSnapshot = {
  path: string;
  content: string;
  type: string;
};

export type ProjectSitePageSnapshot = {
  pageSlug: string;
  name: string;
  filePath: string;
  isDynamicPage: boolean;
  cmsCollectionId?: string | null;
  cmsCollectionSlug?: string | null;
  cmsItemSlug?: string | null;
  seoCmsTitleField?: string | null;
  seoCmsDescriptionField?: string | null;
  seoCmsKeywordsField?: string | null;
  seoCmsImageField?: string | null;
};

export type ProjectSiteSnapshot = {
  projectId: string;
  projectName: string;
  generatedAt: string;
  entryPageSlug: string;
  accessMode: ProjectSiteAccessMode;
  files: ProjectSiteFileSnapshot[];
  pages: ProjectSitePageSnapshot[];
  seoByPage: Record<string, ProjectSiteSeoEntry>;
};

function normalizePathSegment(part: string) {
  return String(part || "")
    .trim()
    .replace(/\\/g, "/")
    .replace(/^\/+|\/+$/g, "");
}

export function normalizeProjectSiteSlug(input: string) {
  return slugify(input || "");
}

export function isProjectSiteAccessMode(value: unknown): value is ProjectSiteAccessMode {
  return PROJECT_SITE_ACCESS_MODES.includes(String(value || "").trim().toLowerCase() as ProjectSiteAccessMode);
}

export function normalizeProjectSiteAccessMode(
  value: unknown,
  canUsePrivate: boolean,
): ProjectSiteAccessMode {
  const normalized = String(value || "").trim().toLowerCase();
  if (normalized === "public") return "public";
  if (normalized === "unlisted") return canUsePrivate ? "unlisted" : "public";
  if (normalized === "private") return canUsePrivate ? "private" : "public";
  return "public";
}

export function buildProjectSitePath(args: {
  slug: string;
  pathSegments?: string[];
  privateAccessToken?: string | null;
}) {
  const slug = normalizeProjectSiteSlug(args.slug);
  if (!slug) return "";

  const segments = (args.pathSegments || [])
    .map((part) => normalizePathSegment(part))
    .filter(Boolean)
    .map((part) => encodeURIComponent(part));
  const tail = segments.length ? `/${segments.join("/")}` : "";
  const path = `${PROJECT_SITE_ROUTE_PREFIX}/${encodeURIComponent(slug)}${tail}`;

  const accessToken = String(args.privateAccessToken || "").trim();
  if (!accessToken) return path;

  const params = new URLSearchParams({ [PROJECT_SITE_PRIVATE_KEY_PARAM]: accessToken });
  return `${path}?${params.toString()}`;
}

export function buildProjectSiteUrlFromBase(
  baseUrl: string,
  args: {
    slug: string;
    pathSegments?: string[];
    privateAccessToken?: string | null;
  },
) {
  const base = String(baseUrl || "").trim().replace(/\/+$/, "");
  const path = buildProjectSitePath(args);
  if (!base || !path) return path;
  return `${base}${path}`;
}

export function buildProjectSiteUrlFromRequest(
  request: Request,
  args: {
    slug: string;
    pathSegments?: string[];
    privateAccessToken?: string | null;
  },
) {
  const configuredBase = String(process.env.NEXT_PUBLIC_SITE_URL || "").trim();
  if (configuredBase) {
    return buildProjectSiteUrlFromBase(configuredBase, args);
  }

  try {
    const requestUrl = new URL(request.url);
    return buildProjectSiteUrlFromBase(requestUrl.origin, args);
  } catch {
    return buildProjectSitePath(args);
  }
}
