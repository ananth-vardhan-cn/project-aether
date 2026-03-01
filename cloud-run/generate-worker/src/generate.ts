import { GoogleGenAI } from "@google/genai";
import { createClient } from "@supabase/supabase-js";
import type { ChatAttachment, GenerateAppRequest, GenerateAppResponse } from "./types.js";
import { parseXmlResponse } from "./parse-response.js";
import { sanitizePrompt } from "./sanitize.js";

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

async function updateSessionProgress(args: {
  supabaseUrl: string;
  serviceRoleKey: string;
  sessionId: string;
  userId: string;
  status: string;
  steps: GenerationStep[];
  buildPlan?: string;
  errorMessage?: string;
}) {
  const { supabaseUrl, serviceRoleKey, sessionId, userId, status, steps, buildPlan, errorMessage } = args;
  if (!supabaseUrl || !serviceRoleKey) return;
  const supabase = createClient(supabaseUrl, serviceRoleKey);
  try {
    const updateData: Record<string, unknown> = {
      status,
      steps,
      error_message: errorMessage,
      updated_at: new Date().toISOString(),
    };
    if (buildPlan) updateData.build_plan = buildPlan;
    await supabase.from("generation_sessions").update(updateData).eq("id", sessionId).eq("user_id", userId);
  } catch {
    // best-effort
  }
}

type GeminiInlineDataPart = { inlineData: { mimeType: string; data: string } };

async function toGeminiInlineDataParts(attachments: ChatAttachment[]): Promise<GeminiInlineDataPart[]> {
  const maxBytes = 10 * 1024 * 1024;
  const imageAttachments = (attachments || [])
    .filter((a) => a && typeof a.url === "string" && (a.kind === "image" || (a.mimeType || "").startsWith("image/")))
    .slice(0, 2);

  const parts: GeminiInlineDataPart[] = [];
  for (const att of imageAttachments) {
    const declaredSize = Number(att.size || 0);
    if (declaredSize && declaredSize > maxBytes) throw new Error(`Attachment "${att.name}" is too large. Max 10MB.`);

    const res = await fetch(att.url, { redirect: "follow" });
    if (!res.ok) throw new Error(`Failed to fetch attachment "${att.name}" (${res.status}).`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > maxBytes) throw new Error(`Attachment "${att.name}" is too large. Max 10MB.`);
    const contentType = (res.headers.get("content-type") || att.mimeType || "").split(";")[0].trim();
    if (!contentType.startsWith("image/")) throw new Error(`Attachment "${att.name}" is not an image.`);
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
    return { error: "Only Google Gemini is supported." };
  }

  const modelId = String(request.modelId || "gemini-3-flash-preview").trim();
  const promptCheck = sanitizePrompt(request.prompt);
  if (!promptCheck.ok) return { error: promptCheck.error };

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

  let steps: GenerationStep[] = [{
    id: "init",
    label: "Analyzing requirements",
    status: "in-progress",
  }];
  let streamedBuildPlan = "";
  if (sessionId && supabaseUrl && serviceRoleKey) {
    await updateSessionProgress({
      supabaseUrl,
      serviceRoleKey,
      sessionId,
      userId,
      status: "generating",
      steps,
    });
  }

  const inlineParts = await toGeminiInlineDataParts(request.attachments || []);
  const contents = inlineParts.length
    ? [{ role: "user", parts: [{ text: finalPrompt }, ...inlineParts] }]
    : [{ role: "user", parts: [{ text: finalPrompt }] }];

  const project = String(process.env.GCP_PROJECT_ID || process.env.GOOGLE_CLOUD_PROJECT || "").trim();
  const location = String(process.env.VERTEX_LOCATION || process.env.GOOGLE_CLOUD_LOCATION || "us-central1").trim();
  if (!project) return { error: "Worker misconfigured: missing GCP project id." };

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
    if (!sessionId || !supabaseUrl || !serviceRoleKey) return;
    const now = Date.now();
    if (!force && now - lastSessionWriteAt < 1500) return; // throttle
    lastSessionWriteAt = now;
    await updateSessionProgress({
      supabaseUrl,
      serviceRoleKey,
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
  if (sessionId && supabaseUrl && serviceRoleKey) {
    await updateSessionProgress({
      supabaseUrl,
      serviceRoleKey,
      sessionId,
      userId,
      status: "completed",
      steps,
      buildPlan: parsed.buildPlan || streamedBuildPlan || undefined,
    });
  }

  if (!parsed.files.length && !parsed.previewCode.trim()) {
    return { error: "No files were generated." };
  }

  return {
    files: parsed.files,
    previewCode: parsed.previewCode,
    buildPlan: parsed.buildPlan || streamedBuildPlan,
    buildSummary: parsed.buildSummary,
  };
}
