import { GoogleGenAI } from "@google/genai";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { ChatAttachment, GenerateAppRequest, GenerateAppResponse } from "./types.js";
import { parseXmlResponse } from "./parse-response.js";
import { sanitizePrompt } from "./sanitize.js";
import { promises as dns } from "node:dns";
import { isIP } from "node:net";

type GenerationStep = {
  id: string;
  label: string;
  status: "pending" | "in-progress" | "completed";
  fileType?: "tsx" | "ts" | "css" | "json" | "html" | "other";
  lineCount?: number;
};

function getFileType(filename: string): GenerationStep["fileType"] {
  const ext = filename.split(".").pop()?.toLowerCase();
  if (ext === "tsx" || ext === "ts" || ext === "jsx" || ext === "js") return "tsx";
  if (ext === "css") return "css";
  if (ext === "json") return "json";
  if (ext === "html" || ext === "htm") return "html";
  return "other";
}

type SupabaseAdminClient = SupabaseClient<any>;

async function updateSessionProgress(args: {
  supabase: SupabaseAdminClient;
  sessionId: string;
  userId: string;
  status: string;
  steps: GenerationStep[];
  buildPlan?: string;
  errorMessage?: string;
}) {
  const { supabase, sessionId, userId, status, steps, buildPlan, errorMessage } = args;
  try {
    const updateData: any = {
      status,
      steps,
      error_message: errorMessage,
      updated_at: new Date().toISOString(),
    };
    if (buildPlan) updateData.build_plan = buildPlan;
    await (supabase as any)
      .from("generation_sessions")
      .update(updateData)
      .eq("id", sessionId)
      .eq("user_id", userId);
  } catch {
    // best-effort
  }
}

type GeminiInlineDataPart = { inlineData: { mimeType: string; data: string } };

class HttpError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function isLocalHostname(hostname: string) {
  const normalized = String(hostname || "").trim().toLowerCase();
  if (!normalized) return false;
  return (
    normalized === "localhost"
    || normalized === "127.0.0.1"
    || normalized === "0.0.0.0"
    || normalized.endsWith(".localhost")
  );
}

function isPrivateIpv4(ip: string) {
  const parts = ip.split(".").map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b] = parts;
  if (a === 10) return true;
  if (a === 127) return true;
  if (a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  return false;
}

function isPrivateIpv6(ip: string) {
  const normalized = ip.toLowerCase();
  if (normalized === "::1") return true;
  if (normalized.startsWith("fe80:")) return true; // link-local
  if (normalized.startsWith("fc") || normalized.startsWith("fd")) return true; // unique local
  return false;
}

function isPrivateIpLiteral(hostname: string) {
  const ipType = isIP(hostname);
  if (!ipType) return false;
  if (ipType === 4) return isPrivateIpv4(hostname);
  return isPrivateIpv6(hostname);
}

function normalizeHostname(value: string) {
  return String(value || "").trim().toLowerCase().replace(/\.+$/, "");
}

function parseAllowedHosts() {
  const out = new Set<string>();
  const raw = String(process.env.AETHER_ATTACHMENT_HOST_ALLOWLIST || "").trim();
  if (raw) {
    for (const entry of raw.split(",")) {
      const host = normalizeHostname(entry);
      if (host) out.add(host);
    }
  }
  const supabaseUrl = String(process.env.SUPABASE_URL || "").trim();
  try {
    const host = normalizeHostname(new URL(supabaseUrl).hostname);
    if (host) out.add(host);
  } catch {
    // ignore
  }
  return out;
}

async function coerceAttachmentUrl(raw: string, allowedHosts: Set<string>) {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new HttpError(400, "Invalid attachment URL.");
  }

  const protocol = url.protocol.toLowerCase();
  const hostname = normalizeHostname(url.hostname);
  if (!hostname) throw new HttpError(400, "Invalid attachment URL.");

  if (protocol !== "https:" && !(protocol === "http:" && isLocalHostname(hostname))) {
    throw new HttpError(400, "Attachment URL must use https.");
  }

  if (isPrivateIpLiteral(hostname)) {
    throw new HttpError(400, "Attachment URL host is not allowed.");
  }

  if (!allowedHosts.size) {
    throw new HttpError(500, "Worker misconfigured: missing attachment host allowlist.");
  }

  if (!allowedHosts.has(hostname)) {
    throw new HttpError(400, "Attachment URL host is not allowed.");
  }

  // Basic SSRF hardening: block hostnames that resolve to private/link-local IPs.
  // (DNS rebinding is still possible; the allowlist should remain the primary control.)
  if (!isLocalHostname(hostname)) {
    try {
      const records = await dns.lookup(hostname, { all: true, verbatim: true });
      for (const record of records) {
        if (record?.address && isPrivateIpLiteral(record.address)) {
          throw new HttpError(400, "Attachment URL host is not allowed.");
        }
      }
    } catch (err: unknown) {
      if (err instanceof HttpError) throw err;
      throw new HttpError(400, "Unable to resolve attachment URL host.");
    }
  }

  return url;
}

async function toGeminiInlineDataParts(attachments: ChatAttachment[]): Promise<GeminiInlineDataPart[]> {
  const maxBytes = 10 * 1024 * 1024;
  const allowedHosts = parseAllowedHosts();
  const imageAttachments = (attachments || [])
    .filter((a) => a && typeof a.url === "string" && (a.kind === "image" || (a.mimeType || "").startsWith("image/")))
    .slice(0, 2);

  const parts: GeminiInlineDataPart[] = [];
  for (const att of imageAttachments) {
    const declaredSize = Number(att.size || 0);
    if (declaredSize && declaredSize > maxBytes) {
      throw new HttpError(413, `Attachment "${att.name}" is too large. Max 10MB.`);
    }

    const safeUrl = await coerceAttachmentUrl(att.url, allowedHosts);
    const res = await fetch(safeUrl, { redirect: "manual" });
    if (res.status >= 300 && res.status < 400) {
      throw new HttpError(400, `Attachment "${att.name}" URL redirected.`);
    }
    if (!res.ok) throw new HttpError(400, `Failed to fetch attachment "${att.name}" (${res.status}).`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > maxBytes) throw new HttpError(413, `Attachment "${att.name}" is too large. Max 10MB.`);
    const contentType = (res.headers.get("content-type") || att.mimeType || "").split(";")[0].trim();
    if (!contentType.startsWith("image/")) throw new HttpError(400, `Attachment "${att.name}" is not an image.`);
    parts.push({ inlineData: { mimeType: contentType, data: buf.toString("base64") } });
  }
  return parts;
}

function parseNumberEnv(name: string): number | null {
  const raw = Number(process.env[name] || "");
  if (!Number.isFinite(raw) || raw <= 0) return null;
  return Math.round(raw);
}

function resolveMaxOutputTokens(modelId: string) {
  const isPro = String(modelId || "").includes("3.1-pro");
  const raw = parseNumberEnv(isPro ? "AETHER_GEMINI_MAX_OUTPUT_TOKENS_PRO" : "AETHER_GEMINI_MAX_OUTPUT_TOKENS_FLASH");
  if (raw != null) return Math.min(Math.max(raw, 2048), 65536);
  return isPro ? 24576 : 65536;
}

function resolveVertexModel(modelId: string) {
  const raw = String(modelId || "").trim();
  const isPro = raw.includes("3.1-pro");
  const isFlash = raw.includes("3-flash");
  if (isPro) return String(process.env.AETHER_VERTEX_MODEL_PRO || raw).trim() || raw;
  if (isFlash) return String(process.env.AETHER_VERTEX_MODEL_FLASH || raw).trim() || raw;
  return raw;
}

const DEFAULT_SYSTEM_INSTRUCTION = `
You are Badger, an elite frontend engineer.

You are generating a deployable static website (HTML/CSS/JS), not a React/Next/Vite app.

Output requirements:
- Always include an \`index.html\` file.
- Always include Tailwind via CDN in \`index.html\` (https://cdn.tailwindcss.com).
- Use Tailwind utility classes for layout, spacing, sizing, typography, and colors.
- Prefer a single-page site: put CSS in a <style> tag and JS in a <script> tag inside \`index.html\`.
- Avoid framework-specific code (no React, no imports).

Output format:
<project>
  <build_plan>...</build_plan>
  <file name="index.html">...</file>
  <build_summary>Start with "Done!" then list key sections as bullet points.</build_summary>
</project>
`.trim();

const SYSTEM_INSTRUCTION = String(process.env.AETHER_SYSTEM_INSTRUCTION || DEFAULT_SYSTEM_INSTRUCTION).trim();

export async function runGeneration(args: {
  jobId: string;
  userId: string;
  request: GenerateAppRequest;
}): Promise<GenerateAppResponse> {
  const { userId, request } = args;

  const provider = request.provider || "gemini";
  if (provider !== "gemini") {
    return { error: "Only Google Gemini is supported.", status: 400 };
  }

  const modelId = String(request.modelId || "gemini-3-flash-preview").trim();
  const promptCheck = sanitizePrompt(request.prompt);
  if (!promptCheck.ok) return { error: promptCheck.error, status: 400 };

  // Build prompt with file context (parity with Edge Function)
  const currentFiles = Array.isArray(request.currentFiles) ? request.currentFiles : [];
  const existingFileNames = new Set(currentFiles.map((f) => f.name));
  let finalPrompt = promptCheck.prompt;
  if (currentFiles.length > 0) {
    const fileContext = currentFiles.map((f) => `FILE: ${f.name}\n${f.content}`).join("\n\n");
    finalPrompt = `
CURRENT PROJECT FILES:
${fileContext}

USER REQUEST:
${promptCheck.prompt}

INSTRUCTIONS:
1. Update the project files to meet the user's request.
2. IF this is a fix or update, ONLY return the files that need modification.
3. Follow the XML format.
`.trim();
  }

  const supabaseUrl = String(process.env.SUPABASE_URL || "").trim();
  const serviceRoleKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  const sessionId = String(request.sessionId || "").trim();
  const supabaseAdmin: SupabaseAdminClient | null =
    sessionId && supabaseUrl && serviceRoleKey
      ? (createClient(supabaseUrl, serviceRoleKey, {
          auth: { persistSession: false, autoRefreshToken: false },
        }) as unknown as SupabaseAdminClient)
      : null;

  let steps: GenerationStep[] = [{
    id: "init",
    label: "Analyzing requirements",
    status: "in-progress",
  }];
  let streamedBuildPlan = "";
  if (supabaseAdmin) {
    await updateSessionProgress({
      supabase: supabaseAdmin,
      sessionId,
      userId,
      status: "generating",
      steps,
    });
  }

  let inlineParts: GeminiInlineDataPart[] = [];
  try {
    inlineParts = await toGeminiInlineDataParts(request.attachments || []);
  } catch (err: unknown) {
    if (err instanceof HttpError) {
      return { error: err.message, status: err.status };
    }
    const message = err instanceof Error ? err.message : String(err);
    return { error: message || "Invalid attachments.", status: 400 };
  }
  const contents = inlineParts.length
    ? [{ role: "user", parts: [{ text: finalPrompt }, ...inlineParts] }]
    : [{ role: "user", parts: [{ text: finalPrompt }] }];

  const project = String(process.env.GCP_PROJECT_ID || process.env.GOOGLE_CLOUD_PROJECT || "").trim();
  const location = String(process.env.VERTEX_LOCATION || process.env.GOOGLE_CLOUD_LOCATION || "us-central1").trim();
  if (!project) return { error: "Worker misconfigured: missing GCP project id.", status: 500 };

  const vertexModel = resolveVertexModel(modelId);
  const maxOutputTokens = resolveMaxOutputTokens(modelId);

  // Use Google Gen AI SDK in Vertex mode.
  // This supports Gemini models that are published in the "global" location.
  const ai = new GoogleGenAI({
    vertexai: true,
    project,
    location,
  });

  let fullText = "";
  const seenFiles = new Set<string>();
  let sawProjectClose = false;
  let lastTokenScanIndex = 0;
  let buildPlanStartPos: number | null = null;
  let openFileName: string | null = null;
  const fileLineCounts = new Map<string, number>();
  let lastSessionWriteAt = 0;

  const maybeWriteSession = async (force = false) => {
    if (!supabaseAdmin) return;
    const now = Date.now();
    if (!force && now - lastSessionWriteAt < 1500) return; // throttle
    lastSessionWriteAt = now;
    await updateSessionProgress({
      supabase: supabaseAdmin,
      sessionId,
      userId,
      status: "generating",
      steps,
      buildPlan: streamedBuildPlan || undefined,
    });
  };

  const stream = await ai.models.generateContentStream({
    model: vertexModel,
    contents,
    config: {
      systemInstruction: SYSTEM_INSTRUCTION,
      temperature: 0.6,
      maxOutputTokens,
    },
  });

  for await (const chunk of stream) {
    const partText = String((chunk as { text?: string }).text || "");
    if (!partText) continue;
    fullText += partText;

    if (openFileName) {
      const added = (partText.match(/\n/g) || []).length;
      if (added) fileLineCounts.set(openFileName, (fileLineCounts.get(openFileName) || 0) + added);
    }

    let dirty = false;
    if (steps[0].status === "in-progress" && fullText.length > 50) {
      steps[0].status = "completed";
      dirty = true;
    }

    const scanStart = Math.max(0, Math.min(lastTokenScanIndex, fullText.length));
    const scanText = fullText.slice(scanStart);
    const tokenRegex = /<build_plan>|<\/build_plan>|<file name="([^"]+)">|<\/file>|<\/project>/g;
    let m: RegExpExecArray | null;
    while ((m = tokenRegex.exec(scanText)) !== null) {
      const absoluteIndex = scanStart + (m.index || 0);
      const token = m[0];

      if (token === "<build_plan>") {
        if (!streamedBuildPlan && buildPlanStartPos == null) buildPlanStartPos = absoluteIndex + token.length;
        continue;
      }
      if (token === "</build_plan>") {
        if (!streamedBuildPlan && buildPlanStartPos != null) {
          streamedBuildPlan = fullText.slice(buildPlanStartPos, absoluteIndex).trim();
          buildPlanStartPos = null;
          dirty = true;
        }
        continue;
      }
      if (token === "</project>") {
        sawProjectClose = true;
        dirty = true;
        break;
      }
      if (token === "</file>") {
        if (openFileName) {
          const step = steps.find((s) => s.id === openFileName);
          if (step && step.status !== "completed") {
            step.status = "completed";
            step.lineCount = (fileLineCounts.get(openFileName) || 0) + 1;
            dirty = true;
          }
          openFileName = null;
        }
        continue;
      }

      const fileName = String(m[1] || "").trim();
      if (fileName) {
        openFileName = fileName;
        if (!seenFiles.has(fileName)) {
          seenFiles.add(fileName);
          const action = existingFileNames.has(fileName) ? "Updating" : "Creating";
          steps = steps.concat([{
            id: fileName,
            label: `${action} ${fileName}`,
            status: "in-progress",
            fileType: getFileType(fileName),
          }]);
          dirty = true;
        }
      }
    }

    lastTokenScanIndex = Math.max(0, fullText.length - 512);
    if (dirty) await maybeWriteSession(false);
    if (sawProjectClose) break;
  }

  const parsed = parseXmlResponse(fullText);
  if (parsed.previewCode) {
    steps = steps.concat([{ id: "preview", label: "Generating live preview", status: "completed" }]);
  }
  if (supabaseAdmin) {
    await updateSessionProgress({
      supabase: supabaseAdmin,
      sessionId,
      userId,
      status: "completed",
      steps,
      buildPlan: parsed.buildPlan || streamedBuildPlan || undefined,
    });
  }

  if (!parsed.files.length && !parsed.previewCode.trim()) {
    return { error: "No files were generated.", status: 502 };
  }

  return {
    files: parsed.files,
    previewCode: parsed.previewCode,
    buildPlan: parsed.buildPlan || streamedBuildPlan,
    buildSummary: parsed.buildSummary,
  };
}
