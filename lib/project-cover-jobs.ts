import "server-only";

import { createHash, randomUUID } from "node:crypto";

import { normalizePageSlug, normalizeProjectFilePath } from "@/lib/page-path";
import { loadAuthorizedProjectForCover } from "@/lib/project-cover-capture";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";

type AuthorizedProject = Awaited<ReturnType<typeof loadAuthorizedProjectForCover>>;

type ProjectCoverCaptureJobRow = {
  id: string;
  user_id: string;
  project_id: string;
  page_slug: string;
  status: "pending" | "running" | "completed" | "failed" | "cancelled";
  source_signature: string;
  request_payload: unknown;
  result_payload: unknown;
  thumbnail_path: string | null;
  original_image_path: string | null;
  error_message: string | null;
  retry_count: number;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
};

type InlineCaptureInput = {
  inlineHtml?: string;
  title?: string;
  forceRefresh?: boolean;
};

type StartProjectCoverCaptureJobRpcSuccess = {
  ok: true;
  deduped?: boolean;
  job: ProjectCoverCaptureJobRow;
};

type StartProjectCoverCaptureJobRpcFailure = {
  ok: false;
  code: string;
  message: string;
};

type StartProjectCoverCaptureJobRpcResult =
  | StartProjectCoverCaptureJobRpcSuccess
  | StartProjectCoverCaptureJobRpcFailure;

export type ProjectCoverCaptureJob = {
  id: string;
  userId: string;
  projectId: string;
  pageSlug: string;
  status: ProjectCoverCaptureJobRow["status"];
  sourceSignature: string;
  requestPayload: unknown;
  resultPayload: unknown;
  thumbnailPath: string | null;
  originalImagePath: string | null;
  errorMessage: string | null;
  retryCount: number;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type PreparedProjectCoverCapture = {
  projectId: string;
  userId: string;
  pageSlug: string;
  sourceSignature: string;
  requestPayload: Record<string, unknown>;
};

const PROJECT_STATE_CAPTURE_SIGNATURE_VERSION = 1;
const INLINE_HTML_CAPTURE_SIGNATURE_VERSION = 3;

function asString(value: unknown) {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

function toProjectCoverCaptureJob(row: ProjectCoverCaptureJobRow): ProjectCoverCaptureJob {
  return {
    id: asString(row.id),
    userId: asString(row.user_id),
    projectId: asString(row.project_id),
    pageSlug: normalizePageSlug(asString(row.page_slug || "home")),
    status: row.status,
    sourceSignature: asString(row.source_signature),
    requestPayload: row.request_payload ?? null,
    resultPayload: row.result_payload ?? null,
    thumbnailPath: asString(row.thumbnail_path).trim() || null,
    originalImagePath: asString(row.original_image_path).trim() || null,
    errorMessage: asString(row.error_message).trim() || null,
    retryCount: Number(row.retry_count || 0),
    startedAt: asString(row.started_at).trim() || null,
    completedAt: asString(row.completed_at).trim() || null,
    createdAt: asString(row.created_at),
    updatedAt: asString(row.updated_at),
  };
}

function buildProjectCoverSourceSignature(authorizedProject: AuthorizedProject, pageSlugInput: string) {
  return buildProjectCoverSourceSignatureWithSalt(authorizedProject, pageSlugInput, "");
}

function buildProjectCoverSourceSignatureWithSalt(
  authorizedProject: AuthorizedProject,
  pageSlugInput: string,
  refreshSalt: string,
) {
  const pageSlug = normalizePageSlug(pageSlugInput || "home");
  const fingerprint = {
    version: PROJECT_STATE_CAPTURE_SIGNATURE_VERSION,
    projectId: authorizedProject.project.id,
    pageSlug,
    refreshSalt: asString(refreshSalt || ""),
    previewCode: asString(authorizedProject.project.preview_code || ""),
    files: authorizedProject.project.files
      .map((file) => ({
        name: normalizeProjectFilePath(file.name),
        type: asString(file.type),
        content: asString(file.content),
      }))
      .sort((left, right) => left.name.localeCompare(right.name)),
    pages: authorizedProject.pages
      .map((page) => ({
        pageSlug: normalizePageSlug(page.page_slug || "home"),
        code: asString(page.code || ""),
      }))
      .sort((left, right) => left.pageSlug.localeCompare(right.pageSlug)),
  };

  return createHash("sha256")
    .update(JSON.stringify(fingerprint))
    .digest("hex");
}

function buildInlineProjectCoverSourceSignature(args: {
  projectId: string;
  pageSlug: string;
  inlineHtml: string;
  title?: string;
  refreshSalt?: string;
}) {
  return createHash("sha256")
    .update(JSON.stringify({
      version: INLINE_HTML_CAPTURE_SIGNATURE_VERSION,
      projectId: args.projectId,
      pageSlug: args.pageSlug,
      inlineHtml: args.inlineHtml,
      title: asString(args.title || ""),
      refreshSalt: asString(args.refreshSalt || ""),
    }))
    .digest("hex");
}

export async function prepareProjectCoverCapture(
  request: Request,
  projectId: string,
  pageSlugInput: string,
  input?: InlineCaptureInput,
): Promise<PreparedProjectCoverCapture> {
  const authorizedProject = await loadAuthorizedProjectForCover(request, projectId);
  const pageSlug = normalizePageSlug(pageSlugInput || "home");
  const inlineHtml = asString(input?.inlineHtml || "");
  const title = asString(input?.title || "");
  const forceRefresh = Boolean(input?.forceRefresh);
  const refreshSalt = forceRefresh ? randomUUID() : "";
  const usingInlineHtml = inlineHtml.trim().length > 0;
  const sourceSignature = usingInlineHtml
    ? buildInlineProjectCoverSourceSignature({
        projectId: authorizedProject.project.id,
        pageSlug,
        inlineHtml,
        title,
        refreshSalt,
      })
    : buildProjectCoverSourceSignatureWithSalt(authorizedProject, pageSlug, refreshSalt);

  return {
    projectId: authorizedProject.project.id,
    userId: authorizedProject.project.user_id,
    pageSlug,
    sourceSignature,
    requestPayload: {
      pageSlug,
      sourceSignatureVersion: usingInlineHtml
        ? INLINE_HTML_CAPTURE_SIGNATURE_VERSION
        : PROJECT_STATE_CAPTURE_SIGNATURE_VERSION,
      sourceMode: usingInlineHtml ? "inline_html" : "project_state",
      inlineHtml: usingInlineHtml ? inlineHtml : undefined,
      title: title || undefined,
      forceRefresh: forceRefresh || undefined,
      refreshSalt: refreshSalt || undefined,
      fileCount: authorizedProject.project.files.length,
      pageCount: authorizedProject.pages.length,
    },
  };
}

export async function startProjectCoverCaptureJob(args: {
  request: Request;
  projectId: string;
  pageSlug?: string;
  inlineHtml?: string;
  title?: string;
  forceRefresh?: boolean;
}) {
  const prepared = await prepareProjectCoverCapture(
    args.request,
    args.projectId,
    args.pageSlug || "home",
    {
      inlineHtml: args.inlineHtml,
      title: args.title,
      forceRefresh: args.forceRefresh,
    },
  );
  const admin = getSupabaseAdminClient();

  const { data, error } = await (admin as unknown as {
    rpc: (
      fn: string,
      args: Record<string, unknown>,
    ) => Promise<{ data: StartProjectCoverCaptureJobRpcResult | null; error: { message?: string } | null }>;
  }).rpc("start_project_cover_capture_job", {
    p_user_id: prepared.userId,
    p_project_id: prepared.projectId,
    p_page_slug: prepared.pageSlug,
    p_source_signature: prepared.sourceSignature,
    p_request_payload: prepared.requestPayload,
  });

  if (error || !data) {
    throw new Error(error?.message || "Failed to start project cover capture job.");
  }
  if (!data.ok) {
    throw new Error(data.message || data.code || "Failed to start project cover capture job.");
  }

  return {
    deduped: Boolean(data.deduped),
    job: toProjectCoverCaptureJob(data.job),
    prepared,
  };
}

export async function getLatestProjectCoverCaptureJob(args: {
  request: Request;
  projectId: string;
  pageSlug?: string;
  inlineHtml?: string;
  title?: string;
}) {
  const prepared = await prepareProjectCoverCapture(
    args.request,
    args.projectId,
    args.pageSlug || "home",
    {
      inlineHtml: args.inlineHtml,
      title: args.title,
    },
  );
  const admin = getSupabaseAdminClient();

  const { data, error } = await admin
    .from("project_cover_capture_jobs")
    .select("id,user_id,project_id,page_slug,status,source_signature,request_payload,result_payload,thumbnail_path,original_image_path,error_message,retry_count,started_at,completed_at,created_at,updated_at")
    .eq("project_id", prepared.projectId)
    .eq("user_id", prepared.userId)
    .eq("page_slug", prepared.pageSlug)
    .eq("source_signature", prepared.sourceSignature)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle() as { data: ProjectCoverCaptureJobRow | null; error: { message?: string } | null };

  if (error) {
    throw new Error(error.message || "Failed to load project cover capture job.");
  }

  return data ? toProjectCoverCaptureJob(data) : null;
}

export async function getProjectCoverCaptureJobById(args: {
  request: Request;
  projectId: string;
  jobId: string;
}) {
  const authorizedProject = await loadAuthorizedProjectForCover(args.request, args.projectId);
  const admin = getSupabaseAdminClient();
  const jobId = asString(args.jobId).trim();
  if (!jobId) {
    throw new Error("jobId is required.");
  }

  const { data, error } = await admin
    .from("project_cover_capture_jobs")
    .select("id,user_id,project_id,page_slug,status,source_signature,request_payload,result_payload,thumbnail_path,original_image_path,error_message,retry_count,started_at,completed_at,created_at,updated_at")
    .eq("id", jobId)
    .eq("project_id", authorizedProject.project.id)
    .eq("user_id", authorizedProject.project.user_id)
    .maybeSingle() as { data: ProjectCoverCaptureJobRow | null; error: { message?: string } | null };

  if (error) {
    throw new Error(error.message || "Failed to load project cover capture job.");
  }

  return data ? toProjectCoverCaptureJob(data) : null;
}
