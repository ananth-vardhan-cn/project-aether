import "server-only";

import { mergeProjectFilesWithPageRows, type ProjectPageSnapshot } from "@/aether/lib/app-content-helpers";
import type { File as ProjectFile } from "@/aether/types";
import { pickCmsItemBySlug, pickPreferredCmsItem, renderCmsDynamicPage } from "@/aether/lib/cmsRuntime";
import { fileNameToPageSlug, inferProjectFileType, normalizePageSlug, normalizeProjectFilePath, pageSlugToFileName } from "@/lib/page-path";
import {
  buildProjectSitePath,
  buildProjectSiteUrlFromBase,
  buildProjectSiteUrlFromRequest,
  normalizeProjectSiteAccessMode,
  normalizeProjectSiteSlug,
  PROJECT_SITE_DEPLOYMENT_STATUSES,
  type ProjectSiteAccessMode,
  type ProjectSiteDeploymentStatus,
  type ProjectSiteFileSnapshot,
  type ProjectSitePageSnapshot,
  type ProjectSiteSeoEntry,
  type ProjectSiteSnapshot,
} from "@/lib/project-sites";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";

export type StudioSiteDeployState = {
  publishSlug: string;
  title: string;
  pageSlug: string;
  seoByPage: Record<string, ProjectSiteSeoEntry>;
  accessMode: ProjectSiteAccessMode;
  canUsePrivate: boolean;
  deploymentStatus: ProjectSiteDeploymentStatus | null;
  deploymentVersionNumber: number | null;
  deployedUrl: string | null;
};

export type ProjectSiteDeployResult = {
  siteId: string;
  siteSlug: string;
  accessMode: ProjectSiteAccessMode;
  deploymentId: string;
  deploymentStatus: ProjectSiteDeploymentStatus;
  deploymentVersionNumber: number;
  deployedUrlPath: string;
  deployedUrl: string;
  privateAccessToken: string | null;
};

export type ProjectSiteRuntimePayload = {
  siteId: string;
  projectId: string;
  slug: string;
  accessMode: ProjectSiteAccessMode;
  currentStatus: ProjectSiteDeploymentStatus;
  currentVersionNumber: number;
  privateAccessToken: string | null;
  snapshot: ProjectSiteSnapshot;
};

type DeploymentRow = Record<string, unknown>;
type SiteRow = Record<string, unknown>;

function asString(value: unknown) {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

function asNumber(value: unknown) {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function asNullableString(value: unknown) {
  const normalized = asString(value).trim();
  return normalized || null;
}

function normalizeSeoByPage(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};

  const output: Record<string, ProjectSiteSeoEntry> = {};
  for (const [rawPageSlug, rawEntry] of Object.entries(value as Record<string, unknown>)) {
    const pageSlug = normalizePageSlug(rawPageSlug);
    if (!pageSlug || !rawEntry || typeof rawEntry !== "object" || Array.isArray(rawEntry)) continue;
    const entry = rawEntry as Record<string, unknown>;
    output[pageSlug] = {
      title: asNullableString(entry.title) || undefined,
      keywords: asNullableString(entry.keywords) || undefined,
      description: asNullableString(entry.description) || undefined,
      faviconPath: asNullableString(entry.faviconPath) || undefined,
    };
  }
  return output;
}

function createPrivateAccessToken() {
  return crypto.randomUUID().replace(/-/g, "");
}

function normalizeDeploymentStatus(value: unknown): ProjectSiteDeploymentStatus | null {
  const normalized = asString(value).trim().toLowerCase();
  return PROJECT_SITE_DEPLOYMENT_STATUSES.includes(normalized as ProjectSiteDeploymentStatus)
    ? (normalized as ProjectSiteDeploymentStatus)
    : null;
}

function buildAbsoluteProjectSiteUrl(args: {
  request?: Request;
  slug: string;
  privateAccessToken?: string | null;
}) {
  const configuredBase = asString(process.env.NEXT_PUBLIC_SITE_URL).trim();
  if (configuredBase) {
    return buildProjectSiteUrlFromBase(configuredBase, {
      slug: args.slug,
      privateAccessToken: args.privateAccessToken,
    });
  }
  if (args.request) {
    return buildProjectSiteUrlFromRequest(args.request, {
      slug: args.slug,
      privateAccessToken: args.privateAccessToken,
    });
  }
  return buildProjectSiteUrlFromBase("http://localhost", {
    slug: args.slug,
    privateAccessToken: args.privateAccessToken,
  });
}

function getProjectSiteUrlParts(args: {
  request?: Request;
  slug: string;
  accessMode: ProjectSiteAccessMode;
  privateAccessToken?: string | null;
}) {
  const privateAccessToken =
    args.accessMode === "private" ? asNullableString(args.privateAccessToken) : null;
  const deployedUrl = buildAbsoluteProjectSiteUrl({
    request: args.request,
    slug: args.slug,
    privateAccessToken,
  });
  const deployedUrlPath = buildProjectSiteUrlFromBase("", {
    slug: args.slug,
    privateAccessToken,
  });

  return {
    deployedUrl,
    deployedUrlPath,
    privateAccessToken,
  };
}

async function getProjectForOwner(args: { projectId: string; userId: string }) {
  const admin = getSupabaseAdminClient();
  const { data, error } = await admin
    .from("projects")
    .select("id,user_id,name,files,preview_code,publish_slug,publish_settings")
    .eq("id", args.projectId)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("Project not found.");

  const ownerId = asString((data as Record<string, unknown>).user_id).trim();
  if (!ownerId || ownerId !== args.userId) {
    throw new Error("Unauthorized: only project owners can deploy sites.");
  }

  return data as Record<string, unknown>;
}

async function getProjectPages(projectId: string) {
  const admin = getSupabaseAdminClient();
  const { data, error } = await admin
    .from("project_pages")
    .select(
      "name,page_slug,code,sort_order,updated_at,is_dynamic_page,cms_collection_id,cms_item_slug,seo_cms_title_field,seo_cms_description_field,seo_cms_keywords_field,seo_cms_image_field"
    )
    .eq("project_id", projectId)
    .order("sort_order", { ascending: true })
    .order("updated_at", { ascending: false });
  if (error) throw error;
  return ((data || []) as Array<Record<string, unknown>>).map((row) => ({
    name: asString(row.name || "").trim() || "Page",
    pageSlug: normalizePageSlug(asString(row.page_slug || "").trim() || "home"),
    code: asString(row.code || ""),
    sortOrder: asNumber(row.sort_order),
    updatedAt: asString(row.updated_at || ""),
    isDynamicPage: Boolean(row.is_dynamic_page),
    cmsCollectionId: asNullableString(row.cms_collection_id),
    cmsItemSlug: asNullableString(row.cms_item_slug),
    seoCmsTitleField: asNullableString(row.seo_cms_title_field),
    seoCmsDescriptionField: asNullableString(row.seo_cms_description_field),
    seoCmsKeywordsField: asNullableString(row.seo_cms_keywords_field),
    seoCmsImageField: asNullableString(row.seo_cms_image_field),
  }));
}

async function getCmsCollectionSlugMap(collectionIds: string[]) {
  const uniqueIds = Array.from(new Set(collectionIds.map((id) => asString(id).trim()).filter(Boolean)));
  if (!uniqueIds.length) return new Map<string, string>();

  const admin = getSupabaseAdminClient();
  const { data, error } = await admin
    .from("cms_collections")
    .select("id,slug")
    .in("id", uniqueIds);
  if (error) throw error;

  const slugMap = new Map<string, string>();
  for (const row of (data || []) as Array<Record<string, unknown>>) {
    const id = asString(row.id || "").trim();
    const slug = normalizePageSlug(asString(row.slug || "").trim());
    if (id && slug) slugMap.set(id, slug);
  }
  return slugMap;
}

async function getProjectSiteByProjectId(projectId: string) {
  const admin = getSupabaseAdminClient();
  const { data, error } = await admin
    .from("project_sites")
    .select("*")
    .eq("project_id", projectId)
    .maybeSingle();
  if (error) throw error;
  return (data || null) as SiteRow | null;
}

export async function getMarketplaceLiveSiteUrlByProjectId(projectId: string) {
  const normalizedProjectId = asString(projectId).trim();
  if (!normalizedProjectId) return null;

  const site = await getProjectSiteByProjectId(normalizedProjectId);
  if (!site) return null;

  const deploymentStatus = normalizeDeploymentStatus(site.current_status);
  const slug = normalizeProjectSiteSlug(asString(site.slug));
  const currentDeploymentId = asNullableString(site.current_deployment_id);
  const accessMode = normalizeProjectSiteAccessMode(site.access_mode, true);

  if (!slug || deploymentStatus !== "live" || !currentDeploymentId || accessMode === "private") {
    return null;
  }

  return buildProjectSitePath({ slug });
}

async function getProjectSiteBySlug(slug: string) {
  const admin = getSupabaseAdminClient();
  const { data, error } = await admin
    .from("project_sites")
    .select("*")
    .ilike("slug", slug)
    .maybeSingle();
  if (error) throw error;
  return (data || null) as SiteRow | null;
}

async function getDeploymentById(deploymentId: string) {
  const admin = getSupabaseAdminClient();
  const { data, error } = await admin
    .from("project_site_deployments")
    .select("*")
    .eq("id", deploymentId)
    .maybeSingle();
  if (error) throw error;
  return (data || null) as DeploymentRow | null;
}

function snapshotFilesFromProject(args: {
  projectFiles: unknown;
  pageRows: Array<{
    pageSlug: string;
    code: string;
    sortOrder: number;
    updatedAt: string;
  }>;
}) {
  const baseFiles = Array.isArray(args.projectFiles)
    ? (args.projectFiles as ProjectFile[])
    : [];

  const mergedFiles = mergeProjectFilesWithPageRows(
    baseFiles.map((file) => ({
      name: normalizeProjectFilePath(asString(file.name || "")),
      content: asString(file.content || ""),
      type: inferProjectFileType(asString(file.name || "")),
    })),
    args.pageRows.map((page) => ({
      pageSlug: page.pageSlug,
      code: page.code,
      sortOrder: page.sortOrder,
      updatedAt: page.updatedAt,
    })) as ProjectPageSnapshot[],
  );

  return mergedFiles
    .map((file) => {
      const path = normalizeProjectFilePath(asString(file.name || ""));
      if (!path) return null;
      return {
        path,
        content: asString(file.content || ""),
        type: inferProjectFileType(path),
      } satisfies ProjectSiteFileSnapshot;
    })
    .filter(Boolean) as ProjectSiteFileSnapshot[];
}

function buildPageSnapshots(args: {
  files: ProjectSiteFileSnapshot[];
  pageRows: Array<{
    name: string;
    pageSlug: string;
    isDynamicPage: boolean;
    cmsCollectionId: string | null;
    cmsItemSlug: string | null;
    seoCmsTitleField: string | null;
    seoCmsDescriptionField: string | null;
    seoCmsKeywordsField: string | null;
    seoCmsImageField: string | null;
  }>;
  collectionSlugMap: Map<string, string>;
  fallbackPageSlug: string;
}) {
  const htmlFilePaths = args.files
    .map((file) => file.path)
    .filter((filePath) => /\.(html?|HTML?)$/.test(filePath));

  if (!args.pageRows.length) {
    const inferred = htmlFilePaths.map((filePath) => {
      const pageSlug = fileNameToPageSlug(filePath);
      return {
        pageSlug,
        name: pageSlug === "home" ? "Home" : pageSlug,
        filePath,
        isDynamicPage: false,
        cmsCollectionId: null,
        cmsCollectionSlug: null,
        cmsItemSlug: null,
        seoCmsTitleField: null,
        seoCmsDescriptionField: null,
        seoCmsKeywordsField: null,
        seoCmsImageField: null,
      } satisfies ProjectSitePageSnapshot;
    });
    if (inferred.length) return inferred;
    return [{
      pageSlug: args.fallbackPageSlug,
      name: args.fallbackPageSlug === "home" ? "Home" : args.fallbackPageSlug,
      filePath: pageSlugToFileName(args.fallbackPageSlug),
      isDynamicPage: false,
      cmsCollectionId: null,
      cmsCollectionSlug: null,
      cmsItemSlug: null,
      seoCmsTitleField: null,
      seoCmsDescriptionField: null,
      seoCmsKeywordsField: null,
      seoCmsImageField: null,
    }];
  }

  return args.pageRows.map((page) => {
    const pageSlug = normalizePageSlug(page.pageSlug || "home");
    const preferredPath = pageSlugToFileName(pageSlug);
    const matchedPath =
      htmlFilePaths.find((filePath) => fileNameToPageSlug(filePath) === pageSlug) ||
      htmlFilePaths.find((filePath) => normalizeProjectFilePath(filePath) === preferredPath) ||
      preferredPath;
    const cmsCollectionId = asNullableString(page.cmsCollectionId);
    return {
      pageSlug,
      name: asString(page.name || "").trim() || pageSlug,
      filePath: matchedPath,
      isDynamicPage: Boolean(page.isDynamicPage),
      cmsCollectionId,
      cmsCollectionSlug: cmsCollectionId ? args.collectionSlugMap.get(cmsCollectionId) || null : null,
      cmsItemSlug: asNullableString(page.cmsItemSlug),
      seoCmsTitleField: asNullableString(page.seoCmsTitleField),
      seoCmsDescriptionField: asNullableString(page.seoCmsDescriptionField),
      seoCmsKeywordsField: asNullableString(page.seoCmsKeywordsField),
      seoCmsImageField: asNullableString(page.seoCmsImageField),
    } satisfies ProjectSitePageSnapshot;
  });
}

function toProjectSettingsPayload(args: {
  current: unknown;
  title: string;
  pageSlug: string;
  publishSlug: string;
  accessMode: ProjectSiteAccessMode;
  seoByPage: Record<string, ProjectSiteSeoEntry>;
  deploymentStatus: ProjectSiteDeploymentStatus;
  deploymentVersionNumber: number;
  deployedUrlPath: string;
}) {
  const current =
    args.current && typeof args.current === "object" && !Array.isArray(args.current)
      ? { ...(args.current as Record<string, unknown>) }
      : {};

  return {
    ...current,
    general: {
      ...((current.general || {}) as Record<string, unknown>),
      title: args.title.trim(),
      pageSlug: args.pageSlug,
      publishSlug: args.publishSlug,
      accessMode: args.accessMode,
    },
    seoByPage: args.seoByPage,
    siteDeploy: {
      ...((current.siteDeploy || {}) as Record<string, unknown>),
      accessMode: args.accessMode,
      status: args.deploymentStatus,
      versionNumber: args.deploymentVersionNumber,
      deployedUrlPath: args.deployedUrlPath,
      updatedAt: new Date().toISOString(),
    },
    updatedAt: new Date().toISOString(),
  };
}

export async function isProjectSiteSlugAvailable(args: {
  slug: string;
  excludeProjectId?: string | null;
}) {
  const admin = getSupabaseAdminClient();
  const slug = normalizeProjectSiteSlug(args.slug);
  if (!slug) {
    return { slug: "", available: false, reason: "URL slug is required." };
  }

  let query = admin
    .from("project_sites")
    .select("id,project_id")
    .ilike("slug", slug)
    .limit(1);

  const excludeProjectId = asNullableString(args.excludeProjectId);
  if (excludeProjectId) {
    query = query.neq("project_id", excludeProjectId);
  }

  const { data, error } = await query;
  if (error) throw error;
  const rows = (data || []) as Array<Record<string, unknown>>;
  return { slug, available: rows.length === 0 };
}

export async function getStudioSiteDeployState(args: {
  userId: string;
  projectId: string;
  defaultTitle: string;
  defaultPageSlug: string;
  canUsePrivate: boolean;
  request?: Request;
}): Promise<StudioSiteDeployState> {
  const project = await getProjectForOwner({
    projectId: asString(args.projectId).trim(),
    userId: args.userId,
  });
  const site = await getProjectSiteByProjectId(asString(project.id));

  const settingsRaw =
    project.publish_settings && typeof project.publish_settings === "object"
      ? (project.publish_settings as Record<string, unknown>)
      : {};
  const general =
    settingsRaw.general && typeof settingsRaw.general === "object"
      ? (settingsRaw.general as Record<string, unknown>)
      : {};
  const sellTemplate =
    settingsRaw.sellTemplate && typeof settingsRaw.sellTemplate === "object"
      ? (settingsRaw.sellTemplate as Record<string, unknown>)
      : {};
  const storedSeoByPage = normalizeSeoByPage(settingsRaw.seoByPage);
  const storedAccessMode = normalizeProjectSiteAccessMode(
    site?.access_mode || general.accessMode || (sellTemplate.isPrivate ? "private" : "public"),
    args.canUsePrivate,
  );

  const projectName = asString(project.name).trim() || asString(args.defaultTitle).trim() || "Untitled Project";
  const publishSlug =
    asString(site?.slug || "").trim() ||
    asString(project.publish_slug || "").trim() ||
    asString(general.publishSlug || "").trim() ||
    normalizeProjectSiteSlug(projectName) ||
    "my-project";
  const pageSlug =
    normalizePageSlug(asString(general.pageSlug || "").trim() || asString(args.defaultPageSlug || "").trim() || "home");
  const title = asString(general.title || "").trim() || projectName;
  const deploymentStatus = normalizeDeploymentStatus(site?.current_status);
  const deploymentVersionNumber =
    site == null ? null : Math.max(asNumber(site.current_version_number), 0) || null;
  const privateAccessToken = asNullableString(site?.private_access_token);

  const deployedUrl =
    site && asNullableString(site.current_deployment_id)
      ? getProjectSiteUrlParts({
          request: args.request,
          slug: publishSlug,
          accessMode: storedAccessMode,
          privateAccessToken,
        }).deployedUrl
      : null;

  return {
    publishSlug,
    title,
    pageSlug,
    seoByPage: storedSeoByPage,
    accessMode: storedAccessMode,
    canUsePrivate: args.canUsePrivate,
    deploymentStatus,
    deploymentVersionNumber,
    deployedUrl,
  };
}

export async function deployProjectSiteFromProject(args: {
  userId: string;
  projectId: string;
  title: string;
  publishSlug: string;
  pageSlug: string;
  seoByPage: Record<string, ProjectSiteSeoEntry>;
  accessMode: ProjectSiteAccessMode;
  canUsePrivate: boolean;
  request?: Request;
}) {
  const admin = getSupabaseAdminClient();
  const projectId = asString(args.projectId).trim();
  if (!projectId) throw new Error("Project id is required.");

  const title = asString(args.title).trim();
  if (!title) throw new Error("Site title is required.");

  const publishSlug = normalizeProjectSiteSlug(args.publishSlug);
  if (!publishSlug) throw new Error("URL slug is required.");

  const project = await getProjectForOwner({ projectId, userId: args.userId });
  const existingSite = await getProjectSiteByProjectId(projectId);

  const availability = await isProjectSiteSlugAvailable({
    slug: publishSlug,
    excludeProjectId: projectId,
  });
  if (!availability.available) {
    throw new Error("This URL is already taken.");
  }

  const nextAccessMode = normalizeProjectSiteAccessMode(args.accessMode, args.canUsePrivate);
  const pageSlug = normalizePageSlug(args.pageSlug || "home");
  const normalizedSeoByPage = normalizeSeoByPage(args.seoByPage);
  const pageRows = await getProjectPages(projectId);
  const collectionSlugMap = await getCmsCollectionSlugMap(
    pageRows.map((page) => page.cmsCollectionId || "").filter(Boolean),
  );
  const files = snapshotFilesFromProject({
    projectFiles: project.files,
    pageRows: pageRows.map((page) => ({
      pageSlug: page.pageSlug,
      code: page.code,
      sortOrder: page.sortOrder,
      updatedAt: page.updatedAt,
    })),
  });
  const pages = buildPageSnapshots({
    files,
    pageRows,
    collectionSlugMap,
    fallbackPageSlug: pageSlug,
  });
  const entryPageSlug =
    pages.find((page) => page.pageSlug === pageSlug)?.pageSlug ||
    pages[0]?.pageSlug ||
    pageSlug;

  const snapshot: ProjectSiteSnapshot = {
    projectId,
    projectName: asString(project.name).trim() || title,
    generatedAt: new Date().toISOString(),
    entryPageSlug,
    accessMode: nextAccessMode,
    files,
    pages,
    seoByPage: normalizedSeoByPage,
  };

  let site: SiteRow | null = existingSite;
  const privateAccessToken =
    nextAccessMode === "private"
      ? asNullableString(existingSite?.private_access_token) || createPrivateAccessToken()
      : null;
  const nowIso = new Date().toISOString();

  if (site) {
    const { data, error } = await admin
      .from("project_sites")
      .update({
        slug: publishSlug,
        access_mode: nextAccessMode,
        current_status: "pending",
        private_access_token: privateAccessToken,
        updated_at: nowIso,
      })
      .eq("id", asString(site.id))
      .select("*")
      .single();
    if (error) throw error;
    site = (data || null) as SiteRow | null;
  } else {
    const { data, error } = await admin
      .from("project_sites")
      .insert({
        project_id: projectId,
        owner_id: args.userId,
        slug: publishSlug,
        access_mode: nextAccessMode,
        current_status: "pending",
        current_version_number: 0,
        private_access_token: privateAccessToken,
      })
      .select("*")
      .single();
    if (error) throw error;
    site = (data || null) as SiteRow | null;
  }

  if (!site) throw new Error("Unable to initialize deploy target.");

  const nextVersionNumber = Math.max(asNumber(site.current_version_number), 0) + 1;
  const siteId = asString(site.id).trim();
  let deployment: DeploymentRow | null = null;

  const failDeployment = async (message: string) => {
    if (deployment?.id) {
      await admin
        .from("project_site_deployments")
        .update({
          status: "failed",
          error_message: message,
        })
        .eq("id", asString(deployment.id));
    }

    await admin
      .from("project_sites")
      .update({
        current_status: "failed",
      })
      .eq("id", siteId);
  };

  try {
    const inserted = await admin
      .from("project_site_deployments")
      .insert({
        site_id: siteId,
        project_id: projectId,
        created_by: args.userId,
        version_number: nextVersionNumber,
        status: "building",
        access_mode: nextAccessMode,
        entry_page_slug: entryPageSlug,
        snapshot,
      })
      .select("*")
      .single();
    if (inserted.error) throw inserted.error;
    deployment = (inserted.data || null) as DeploymentRow | null;
    if (!deployment) throw new Error("Deploy failed to create a deployment record.");

    const { error: buildingStatusError } = await admin
      .from("project_sites")
      .update({
        current_status: "building",
      })
      .eq("id", siteId);
    if (buildingStatusError) throw buildingStatusError;

    const urlParts = getProjectSiteUrlParts({
      request: args.request,
      slug: publishSlug,
      accessMode: nextAccessMode,
      privateAccessToken,
    });

    const projectSettings = toProjectSettingsPayload({
      current: project.publish_settings,
      title,
      pageSlug: entryPageSlug,
      publishSlug,
      accessMode: nextAccessMode,
      seoByPage: normalizedSeoByPage,
      deploymentStatus: "live",
      deploymentVersionNumber: nextVersionNumber,
      deployedUrlPath: urlParts.deployedUrlPath,
    });

    const { error: finalizeDeploymentError } = await admin
      .from("project_site_deployments")
      .update({
        status: "live",
        error_message: null,
        live_at: nowIso,
      })
      .eq("id", asString(deployment.id));
    if (finalizeDeploymentError) throw finalizeDeploymentError;

    const { error: siteUpdateError } = await admin
      .from("project_sites")
      .update({
        slug: publishSlug,
        access_mode: nextAccessMode,
        current_status: "live",
        current_version_number: nextVersionNumber,
        current_deployment_id: asString(deployment.id),
        last_live_deployment_id: asString(deployment.id),
        private_access_token: privateAccessToken,
      })
      .eq("id", siteId);
    if (siteUpdateError) throw siteUpdateError;

    const { error: projectUpdateError } = await admin
      .from("projects")
      .update({
        publish_slug: publishSlug,
        publish_settings: projectSettings,
      })
      .eq("id", projectId)
      .eq("user_id", args.userId);
    if (projectUpdateError) throw projectUpdateError;

    return {
      siteId,
      siteSlug: publishSlug,
      accessMode: nextAccessMode,
      deploymentId: asString(deployment.id),
      deploymentStatus: "live" satisfies ProjectSiteDeploymentStatus,
      deploymentVersionNumber: nextVersionNumber,
      deployedUrlPath: urlParts.deployedUrlPath,
      deployedUrl: urlParts.deployedUrl,
      privateAccessToken,
    } satisfies ProjectSiteDeployResult;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Deploy failed.";
    await failDeployment(message);
    throw error;
  }
}

export async function getProjectSiteRuntimePayloadBySlug(slug: string) {
  const normalizedSlug = normalizeProjectSiteSlug(slug);
  if (!normalizedSlug) return null;

  const site = await getProjectSiteBySlug(normalizedSlug);
  if (!site) return null;

  const activeDeploymentId =
    asNullableString(site.current_deployment_id) || asNullableString(site.last_live_deployment_id);
  if (!activeDeploymentId) return null;

  const deployment = await getDeploymentById(activeDeploymentId);
  if (!deployment) return null;

  const rawSnapshot = deployment.snapshot;
  if (!rawSnapshot || typeof rawSnapshot !== "object" || Array.isArray(rawSnapshot)) {
    return null;
  }

  const snapshotRecord = rawSnapshot as Record<string, unknown>;
  const filesRaw = Array.isArray(snapshotRecord.files) ? snapshotRecord.files : [];
  const pagesRaw = Array.isArray(snapshotRecord.pages) ? snapshotRecord.pages : [];

  const snapshot: ProjectSiteSnapshot = {
    projectId: asString(snapshotRecord.projectId || site.project_id || ""),
    projectName: asString(snapshotRecord.projectName || ""),
    generatedAt: asString(snapshotRecord.generatedAt || deployment.created_at || ""),
    entryPageSlug: normalizePageSlug(
      asString(snapshotRecord.entryPageSlug || deployment.entry_page_slug || "home"),
    ),
    accessMode: normalizeProjectSiteAccessMode(
      snapshotRecord.accessMode || site.access_mode || deployment.access_mode,
      true,
    ),
    files: filesRaw
      .map((file) => {
        const row = (file || {}) as Record<string, unknown>;
        const path = normalizeProjectFilePath(asString(row.path || ""));
        if (!path) return null;
        return {
          path,
          content: asString(row.content || ""),
          type: asString(row.type || inferProjectFileType(path)).trim() || inferProjectFileType(path),
        } satisfies ProjectSiteFileSnapshot;
      })
      .filter((file): file is ProjectSiteFileSnapshot => Boolean(file)),
    pages: pagesRaw
      .map((page) => {
        const row = (page || {}) as Record<string, unknown>;
        const pageSlug = normalizePageSlug(asString(row.pageSlug || ""));
        if (!pageSlug) return null;
        return {
          pageSlug,
          name: asString(row.name || "").trim() || pageSlug,
          filePath: normalizeProjectFilePath(asString(row.filePath || pageSlugToFileName(pageSlug))),
          isDynamicPage: Boolean(row.isDynamicPage),
          cmsCollectionId: asNullableString(row.cmsCollectionId),
          cmsCollectionSlug: asNullableString(row.cmsCollectionSlug),
          cmsItemSlug: asNullableString(row.cmsItemSlug),
          seoCmsTitleField: asNullableString(row.seoCmsTitleField),
          seoCmsDescriptionField: asNullableString(row.seoCmsDescriptionField),
          seoCmsKeywordsField: asNullableString(row.seoCmsKeywordsField),
          seoCmsImageField: asNullableString(row.seoCmsImageField),
        } satisfies ProjectSitePageSnapshot;
      })
      .filter(Boolean) as ProjectSitePageSnapshot[],
    seoByPage: normalizeSeoByPage(snapshotRecord.seoByPage),
  };

  return {
    siteId: asString(site.id),
    projectId: asString(site.project_id),
    slug: asString(site.slug),
    accessMode: normalizeProjectSiteAccessMode(site.access_mode, true),
    currentStatus: normalizeDeploymentStatus(site.current_status) || "pending",
    currentVersionNumber: Math.max(asNumber(site.current_version_number), 0),
    privateAccessToken: asNullableString(site.private_access_token),
    snapshot,
  } satisfies ProjectSiteRuntimePayload;
}

function findSnapshotFile(snapshot: ProjectSiteSnapshot, requestedPath: string) {
  const normalizedPath = normalizeProjectFilePath(requestedPath);
  if (!normalizedPath) return null;

  return (
    snapshot.files.find((file) => normalizeProjectFilePath(file.path) === normalizedPath) ||
    snapshot.files.find((file) => normalizeProjectFilePath(file.path).toLowerCase() === normalizedPath.toLowerCase()) ||
    null
  );
}

async function resolveDynamicPageHtml(args: {
  request: Request;
  slug: string;
  page: ProjectSitePageSnapshot;
  baseHtml: string;
  requestedSegments: string[];
}) {
  const cmsCollectionId = asNullableString(args.page.cmsCollectionId);
  if (!cmsCollectionId) return args.baseHtml;

  const admin = getSupabaseAdminClient();
  const { data, error } = await admin
    .from("cms_items")
    .select("data,is_published,updated_at")
    .eq("collection_id", cmsCollectionId)
    .eq("is_published", true)
    .order("updated_at", { ascending: false });
  if (error) throw error;

  const items = ((data || []) as Array<Record<string, unknown>>).map((row) => ({
    data: (row.data as Record<string, unknown>) || {},
    is_published: Boolean(row.is_published),
  }));

  const routePrimary = normalizePageSlug(args.requestedSegments[0] || "");
  const routeItem = asNullableString(args.requestedSegments[1]);
  const selectedItemSlug =
    asNullableString(args.page.cmsItemSlug) ||
    routeItem ||
    (routePrimary === args.page.pageSlug || routePrimary === asString(args.page.cmsCollectionSlug || "")
      ? routePrimary
      : null) ||
    args.page.pageSlug;

  const item =
    pickCmsItemBySlug(items, selectedItemSlug || "", {
      publishedOnly: true,
      allowDraftFallback: false,
    }) ||
    pickPreferredCmsItem(items, {
      publishedOnly: true,
      allowDraftFallback: false,
    });

  const itemData = (item?.data as Record<string, unknown> | undefined) || null;
  if (!itemData) return args.baseHtml;

  const canonicalSegments =
    args.page.cmsCollectionSlug && asNullableString(itemData.slug)
      ? [args.page.cmsCollectionSlug, asString(itemData.slug)]
      : args.page.pageSlug === "home"
        ? []
        : [args.page.pageSlug];

  return renderCmsDynamicPage({
    templateHtml: args.baseHtml,
    itemData,
    bindings: {
      titleField: args.page.seoCmsTitleField || null,
      descriptionField: args.page.seoCmsDescriptionField || null,
      keywordsField: args.page.seoCmsKeywordsField || null,
      imageField: args.page.seoCmsImageField || null,
      canonicalUrl: buildProjectSiteUrlFromRequest(args.request, {
        slug: args.slug,
        pathSegments: canonicalSegments,
      }),
    },
  });
}

function withHeadTag(html: string) {
  if (/<head[\s>]/i.test(html)) return html;
  if (/<html[\s>]/i.test(html)) {
    return html.replace(/<html([^>]*)>/i, "<html$1><head></head>");
  }
  return `<!doctype html><html><head></head><body>${html}</body></html>`;
}

function replaceOrInjectTag(html: string, pattern: RegExp, nextTag: string) {
  if (pattern.test(html)) {
    return html.replace(pattern, nextTag);
  }
  return html.replace(/<\/head>/i, `${nextTag}</head>`);
}

function escapeHtml(value: string) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function escapeHtmlAttribute(value: string) {
  return escapeHtml(String(value)).replace(/"/g, "&quot;");
}

function applyStaticSeoToHtml(args: {
  html: string;
  seo?: ProjectSiteSeoEntry;
  canonicalUrl?: string;
}) {
  const seo = args.seo || {};
  let html = withHeadTag(args.html);

  if (seo.title) {
    html = replaceOrInjectTag(html, /<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(seo.title)}</title>`);
  }
  if (seo.description) {
    html = replaceOrInjectTag(
      html,
      /<meta\s+name=["']description["'][^>]*>/i,
      `<meta name="description" content="${escapeHtmlAttribute(seo.description)}">`,
    );
  }
  if (seo.keywords) {
    html = replaceOrInjectTag(
      html,
      /<meta\s+name=["']keywords["'][^>]*>/i,
      `<meta name="keywords" content="${escapeHtmlAttribute(seo.keywords)}">`,
    );
  }
  if (args.canonicalUrl) {
    html = replaceOrInjectTag(
      html,
      /<link\s+rel=["']canonical["'][^>]*>/i,
      `<link rel="canonical" href="${escapeHtmlAttribute(args.canonicalUrl)}">`,
    );
  }

  return html;
}

function getTextContentType(filePath: string, fileType: string) {
  const normalizedType = asString(fileType).trim().toLowerCase();
  if (normalizedType === "css") return "text/css; charset=utf-8";
  if (normalizedType === "javascript") return "text/javascript; charset=utf-8";
  if (normalizedType === "json") return "application/json; charset=utf-8";
  if (normalizedType === "html") return "text/html; charset=utf-8";

  const extension = normalizeProjectFilePath(filePath).split(".").pop()?.toLowerCase();
  switch (extension) {
    case "css":
      return "text/css; charset=utf-8";
    case "js":
      return "text/javascript; charset=utf-8";
    case "json":
      return "application/json; charset=utf-8";
    case "svg":
      return "image/svg+xml";
    default:
      return "text/plain; charset=utf-8";
  }
}

export async function renderProjectSiteRequest(args: {
  request: Request;
  runtime: ProjectSiteRuntimePayload;
  rawSegments: string[];
}) {
  const requestedSegments = (args.rawSegments || []).map((segment) => String(segment || "").trim()).filter(Boolean);
  const requestedPath = requestedSegments.join("/");
  const normalizedRequestedPath = normalizeProjectFilePath(requestedPath);
  const snapshot = args.runtime.snapshot;
  const accessMode = args.runtime.accessMode;
  const url = new URL(args.request.url);

  if (accessMode === "private") {
    const key = asString(url.searchParams.get("key") || "").trim();
    const expected = asString(args.runtime.privateAccessToken || "").trim();
    if (!key || !expected || key !== expected) {
      return new Response("Not Found", { status: 404 });
    }
  }

  const exactFile = normalizedRequestedPath ? findSnapshotFile(snapshot, normalizedRequestedPath) : null;
  if (exactFile && exactFile.type !== "html") {
    return new Response(exactFile.content, {
      status: 200,
      headers: {
        "Content-Type": getTextContentType(exactFile.path, exactFile.type),
        "Cache-Control": accessMode === "public" ? "public, max-age=300" : "private, no-store",
      },
    });
  }

  const pageCandidates = snapshot.pages.length
    ? snapshot.pages
    : [{
        pageSlug: snapshot.entryPageSlug || "home",
        name: snapshot.entryPageSlug || "home",
        filePath: pageSlugToFileName(snapshot.entryPageSlug || "home"),
        isDynamicPage: false,
        cmsCollectionId: null,
        cmsCollectionSlug: null,
        cmsItemSlug: null,
        seoCmsTitleField: null,
        seoCmsDescriptionField: null,
        seoCmsKeywordsField: null,
        seoCmsImageField: null,
      } satisfies ProjectSitePageSnapshot];

  const requestedPrimary = normalizePageSlug(requestedSegments[0] || "");
  const exactHtmlPage =
    (exactFile && exactFile.type === "html"
      ? pageCandidates.find((page) => normalizeProjectFilePath(page.filePath) === normalizeProjectFilePath(exactFile.path))
      : null) ||
    pageCandidates.find((page) => page.pageSlug === requestedPrimary) ||
    pageCandidates.find((page) => asString(page.cmsCollectionSlug || "") === requestedPrimary) ||
    pageCandidates.find((page) => page.pageSlug === snapshot.entryPageSlug) ||
    pageCandidates[0];

  if (!exactHtmlPage) {
    return new Response("Not Found", { status: 404 });
  }

  const htmlFile =
    (exactFile && exactFile.type === "html" ? exactFile : null) ||
    findSnapshotFile(snapshot, exactHtmlPage.filePath);
  if (!htmlFile) {
    return new Response("Not Found", { status: 404 });
  }

  let html = htmlFile.content;
  if (exactHtmlPage.isDynamicPage) {
    html = await resolveDynamicPageHtml({
      request: args.request,
      slug: args.runtime.slug,
      page: exactHtmlPage,
      baseHtml: html,
      requestedSegments,
    });
  } else {
    html = applyStaticSeoToHtml({
      html,
      seo: snapshot.seoByPage[exactHtmlPage.pageSlug],
      canonicalUrl: buildProjectSiteUrlFromRequest(args.request, {
        slug: args.runtime.slug,
        pathSegments:
          exactHtmlPage.pageSlug === "home" ? [] : [exactHtmlPage.pageSlug],
        privateAccessToken:
          accessMode === "private" ? args.runtime.privateAccessToken : null,
      }),
    });
  }

  const headers = new Headers({
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": accessMode === "public" ? "public, max-age=60" : "private, no-store",
  });
  if (accessMode !== "public") {
    headers.set("X-Robots-Tag", "noindex, nofollow");
  }
  return new Response(html, { status: 200, headers });
}
