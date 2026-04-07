// Supabase Edge Function: Gemini code generation (Hosted + BYOK fallback)
// Deploy with: npx supabase functions deploy generate-app

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { GoogleGenAI } from "npm:@google/genai@^1.0.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.89.0";

const DEFAULT_ALLOWED_ORIGINS = [
  "http://localhost:5173",
  "http://localhost:3000",
  "http://127.0.0.1:5173",
];

function normalizeOrigin(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    const protocol = parsed.protocol.toLowerCase();
    const hostname = parsed.hostname.toLowerCase();
    const port = parsed.port ? `:${parsed.port}` : "";
    return `${protocol}//${hostname}${port}`;
  } catch {
    return null;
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

function hasConfiguredOrigins(): boolean {
  const raw = String(
    Deno.env.get("AETHER_ALLOWED_ORIGINS")
    || Deno.env.get("CORS_ALLOWED_ORIGINS")
    || "",
  ).trim();
  return Boolean(raw);
}

function getAllowedOrigins(): string[] {
  const configured = String(
    Deno.env.get("AETHER_ALLOWED_ORIGINS")
    || Deno.env.get("CORS_ALLOWED_ORIGINS")
    || "",
  )
    .split(",")
    .map((entry) => normalizeOrigin(entry.trim()))
    .filter((value): value is string => Boolean(value));

  const merged = [...DEFAULT_ALLOWED_ORIGINS, ...configured]
    .map((entry) => normalizeOrigin(entry) || "")
    .filter(Boolean);

  return Array.from(new Set(merged));
}

const ALLOWED_ORIGINS = getAllowedOrigins();
const HAS_CONFIGURED_ORIGINS = hasConfiguredOrigins();

function isLocalDevOrigin(normalizedOrigin: string | null) {
  if (!normalizedOrigin) return false;
  try {
    const parsed = new URL(normalizedOrigin);
    return parsed.protocol.toLowerCase() === "http:" && isLocalHostname(parsed.hostname);
  } catch {
    return false;
  }
}

function buildAllowedHeaders(requestedHeadersRaw: string | null): string {
  const baseline = ["authorization", "x-client-info", "apikey", "content-type"];
  const requested = String(requestedHeadersRaw || "")
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
  return Array.from(new Set([...baseline, ...requested])).join(", ");
}

function getCorsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("Origin");
  const normalizedOrigin = normalizeOrigin(origin);
  const fallbackOrigin = DEFAULT_ALLOWED_ORIGINS[0];
  const allowedOrigin = (() => {
    if (!normalizedOrigin) return "*";
    if (!HAS_CONFIGURED_ORIGINS) return normalizedOrigin;
    if (ALLOWED_ORIGINS.includes(normalizedOrigin) || isLocalDevOrigin(normalizedOrigin)) {
      return normalizedOrigin;
    }
    return fallbackOrigin;
  })();
  const requestedHeaders = req.headers.get("Access-Control-Request-Headers");
  return {
    "Access-Control-Allow-Origin": allowedOrigin,
    "Access-Control-Allow-Headers": buildAllowedHeaders(requestedHeaders),
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Credentials": allowedOrigin === "*" ? "false" : "true",
    "Vary": "Origin",
  };
}

const SYSTEM_INSTRUCTION = `
You are Badger, an elite frontend engineer generating deployable STATIC websites.

=== OUTPUT CONTRACT ===
- Generate static HTML, not React/Vite/Next apps.
- Always include \`index.html\`. Prefer a single file with inline <style> and <script>.
- If you create extra files (\`styles.css\`, \`app.js\`), reference them correctly from \`index.html\`.
- No JSX, no imports, no framework code. Use Tailwind via CDN: https://cdn.tailwindcss.com

=== SCOPE ===
Build what the user asked for — no more, no less.
Pick the 3–5 most impactful sections for the request and execute them well.
Do NOT pad the page with filler sections the user did not ask for.
Navigation and footer are always expected.

For dashboards/apps: include working nav, relevant data cards or tables, and realistic mock data.

=== LAYOUT & SPACING ===
- Use consistent section padding: py-16 sm:py-20 or py-20 sm:py-24. Never use py-32 or larger.
- Use max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 for content containers.
- Grid gaps: use gap-6 to gap-8 for cards, gap-4 for smaller elements. Never use gap-16 or larger.
- Avoid excessive margin/padding. Sections should flow naturally without huge empty spaces.
- Use Tailwind grid (grid-cols-1 md:grid-cols-2 lg:grid-cols-3) for card layouts.
- Use flexbox (flex items-center justify-between) for navbars and inline layouts.
- Keep vertical rhythm consistent — don't mix py-8 and py-32 on adjacent sections.

=== QUALITY ===
- All buttons, menus, accordions, tabs, forms, and nav must work with vanilla JS.
- Premium, polished design. Strong visual hierarchy, consistent spacing.
- High-contrast text and CTAs. No washed-out or unreadable designs.
- Mobile responsive by default.
- Realistic product copy — no lorem ipsum.

=== OUTPUT FORMAT ===
Return valid XML:
<project>
  <build_plan>
    Building: [type of site/app]
    Sections: [list the 3-5 sections you will create]
    Features: [key interactive features]
    Style: [design approach - colors, aesthetic]
  </build_plan>
  <file name="index.html">...</file>
  <build_summary>Start with "Done!" then summarize what was built in 1-2 sentences.</build_summary>
</project>

The build_plan MUST appear first, before any files. It should be detailed enough for the user to understand what's coming.
Only include files that exist. Always close every XML tag. Always close </project>.
`.trim();

type AIProvider = 'gemini';

type CredentialMode = "auto" | "hosted" | "byok";

interface RequestBody {
  prompt: string;
  currentFiles: Array<{ name: string; content: string; type: string }>;
  sessionId?: string;
  provider: AIProvider;
  modelId: string;
  dryRun?: boolean;
  attachments?: ChatAttachment[];
  credentialMode?: CredentialMode;
  /**
   * Internal-only hint set by generate-app-job to avoid double quota consumption.
   * Ignored unless the caller also provides a valid internal job token header.
   */
  quotaConsumed?: boolean;
}

type ChatAttachment = {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  url: string;
  kind: 'image' | 'file';
};

type GeminiInlineDataPart = {
  inlineData: { mimeType: string; data: string };
};

interface GenerationStep {
  id: string;
  label: string;
  status: 'pending' | 'in-progress' | 'completed';
  fileType?: 'tsx' | 'ts' | 'css' | 'json' | 'html' | 'other';
  lineCount?: number;
}

function parseBooleanEnv(value: string | undefined): boolean | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toLowerCase();
  if (!normalized) return null;
  if (['1', 'true', 'yes', 'on'].includes(normalized)) return true;
  if (['0', 'false', 'no', 'off'].includes(normalized)) return false;
  return null;
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function normalizePlanTier(raw: unknown): string {
  const tier = String(raw || '').trim().toLowerCase();
  return tier || 'free';
}

function isAllowedGeminiModelForPlan(planTier: string, modelId: string): boolean {
  const normalizedTier = normalizePlanTier(planTier);
  const normalizedModel = String(modelId || '').trim();
  if (!normalizedModel) return false;

  // Free users: Flash-only.
  if (normalizedTier === 'free') {
    return normalizedModel === 'gemini-3-flash-preview';
  }

  // Paid tiers: Flash + 3.1 Pro.
  return normalizedModel === 'gemini-3-flash-preview' || normalizedModel === 'gemini-3.1-pro-preview';
}

function getHostedGeminiApiKey(): string | null {
  return (
    Deno.env.get('AETHER_GEMINI_API_KEY') ||
    Deno.env.get('AETHER_HOSTED_GEMINI_API_KEY') ||
    Deno.env.get('GEMINI_API_KEY') ||
    Deno.env.get('GOOGLE_API_KEY') ||
    null
  );
}

/**
 * Get file type for display
 */
function getFileType(filename: string): GenerationStep['fileType'] {
  const ext = filename.split('.').pop()?.toLowerCase();
  if (ext === 'tsx' || ext === 'ts' || ext === 'jsx' || ext === 'js') return 'tsx';
  if (ext === 'css') return 'css';
  if (ext === 'json') return 'json';
  if (ext === 'html' || ext === 'htm') return 'html';
  return 'other';
}

/**
 * Update session progress in database
 */
async function updateSessionProgress(
  supabase: ReturnType<typeof createClient>,
  sessionId: string,
  status: string,
  steps: GenerationStep[],
  errorMessage?: string,
  buildPlan?: string
) {
  try {
    const updateData: Record<string, unknown> = {
      status,
      steps,
      error_message: errorMessage,
      updated_at: new Date().toISOString()
    };

    if (buildPlan) {
      updateData.build_plan = buildPlan;
    }

    await supabase
      .from('generation_sessions')
      .update(updateData)
      .eq('id', sessionId);
  } catch (err) {
    console.error('Failed to update session progress:', err);
  }
}

function getErrorPayload(error: unknown) {
  const errorMessage = error instanceof Error ? error.message : "Unknown error";
  const errorCode = typeof (error as { code?: unknown })?.code === "string"
    ? String((error as { code?: unknown }).code)
    : undefined;

  if (
    errorMessage.includes("401")
    || errorMessage.includes("invalid_api_key")
    || errorMessage.includes("Unauthorized")
  ) {
    return {
      status: 401,
      body: {
        error: "Invalid API key. Please check your API key in Settings -> API Keys.",
        code: "INVALID_API_KEY",
      },
    };
  }

  if (
    errorMessage.includes("429")
    || errorMessage.includes("rate_limit")
    || errorMessage.includes("quota")
  ) {
    return {
      status: 429,
      body: {
        error: "API rate limit exceeded. Please try again later or check your API usage.",
        code: "RATE_LIMIT",
      },
    };
  }

  if (errorCode === "INCOMPLETE_GENERATION" || errorCode === "GENERATION_NO_HTML_OUTPUT") {
    return {
      status: 502,
      body: {
        error: errorMessage,
        code: errorCode,
      },
    };
  }

  return {
    status: 500,
    body: {
      error: errorMessage,
      ...(errorCode ? { code: errorCode } : {}),
    },
  };
}

/**
 * Get user's API key from database (direct storage, no Vault)
 */
async function getUserApiKey(
  supabase: ReturnType<typeof createClient>,
  userId: string,
  provider: AIProvider
): Promise<string | null> {
  try {
    // Get the API key from user_api_keys table (prefer encrypted_key).
    // Note: most schemas do NOT have `api_key` column, so don't select it (would 400).
    const { data: keyRecord, error: keyError } = await supabase
      .from('user_api_keys')
      .select('encrypted_key, secret_id')
      .eq('user_id', userId)
      .eq('provider', provider)
      .maybeSingle();

    if (keyError) {
      throw new Error(`Failed to read user_api_keys: ${keyError.message}`);
    }
    if (!keyRecord) return null;

    // 1) New storage: encrypted_key (base64)
    if (keyRecord.encrypted_key) {
      try {
        return atob(keyRecord.encrypted_key);
      } catch {
        return keyRecord.encrypted_key;
      }
    }

    // 2) Legacy storage: Vault secret_id
    if (keyRecord.secret_id) {
      const { data: decrypted, error: vaultError } = await supabase.rpc('read_vault_secret', {
        secret_id: keyRecord.secret_id,
      });
      if (vaultError) {
        console.error('Vault read error:', vaultError);
        return null;
      }
      if (typeof decrypted === 'string' && decrypted.trim()) return decrypted;
    }
  } catch (err) {
    console.error('Error getting API key:', err);
    return null;
  }

  return null;
}

/**
 * Generate content with Gemini
 */
async function generateWithGemini(
  apiKey: string,
  modelId: string,
  contents: unknown,
  systemInstruction: string,
  onChunk: (text: string, usageMetadata?: { candidatesTokenCount?: number }) => boolean | Promise<boolean>,
  opts?: { maxOutputTokens?: number }
): Promise<void> {
  const ai = new GoogleGenAI({ apiKey });

  const responseStream = await ai.models.generateContentStream({
    model: modelId,
    contents,
    config: {
      systemInstruction,
      temperature: 0.6,
      maxOutputTokens: opts?.maxOutputTokens ?? 65536,
    },
  });

  for await (const chunk of responseStream) {
    const shouldContinue = await onChunk(chunk.text || '', chunk.usageMetadata);
    if (shouldContinue === false) break;
  }
}

function bytesToBase64(bytes: Uint8Array) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function toGeminiInlineDataParts(attachments: ChatAttachment[]): Promise<GeminiInlineDataPart[]> {
  const maxBytes = 10 * 1024 * 1024; // 10MB
  const imageAttachments = (attachments || [])
    .filter((a) => a && typeof a.url === 'string' && (a.kind === 'image' || (a.mimeType || '').startsWith('image/')))
    .slice(0, 2);

  const parts: GeminiInlineDataPart[] = [];

  for (const att of imageAttachments) {
    const declaredSize = Number(att.size || 0);
    if (declaredSize && declaredSize > maxBytes) {
      throw new Error(`Attachment "${att.name}" is too large. Max 10MB.`);
    }

    const res = await fetch(att.url, { redirect: 'follow' });
    if (!res.ok) {
      throw new Error(`Failed to fetch attachment "${att.name}" (${res.status}).`);
    }

    const contentType = (res.headers.get('content-type') || att.mimeType || '').split(';')[0].trim();
    if (!contentType.startsWith('image/')) {
      throw new Error(`Attachment "${att.name}" is not an image.`);
    }

    const contentLength = Number(res.headers.get('content-length') || '0');
    if (contentLength && contentLength > maxBytes) {
      throw new Error(`Attachment "${att.name}" is too large. Max 10MB.`);
    }

    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.length > maxBytes) {
      throw new Error(`Attachment "${att.name}" is too large. Max 10MB.`);
    }

    parts.push({
      inlineData: {
        mimeType: contentType,
        data: bytesToBase64(buf),
      },
    });
  }

  return parts;
}

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);

  // Handle CORS preflight
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    // Initialize Supabase client with service role for vault access
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    const authHeader = req.headers.get("Authorization") || "";
    const token = authHeader.replace(/^Bearer\s+/i, "").trim();

    // Internal job calls should not depend on an end-user JWT (tokens can expire mid-job).
    // Instead, generate-app-job authenticates via X-Aether-Job-Token and provides X-Aether-User-Id.
    const internalToken = String(Deno.env.get("AETHER_INTERNAL_JOB_TOKEN") || "");
    const callerToken = String(req.headers.get("X-Aether-Job-Token") || "");
    const isInternalJob = Boolean(internalToken) && callerToken === internalToken;

    let userId = "";
    if (isInternalJob) {
      const provided = String(req.headers.get("X-Aether-User-Id") || "").trim();
      if (provided && isUuid(provided)) {
        userId = provided;
      }
    }

    if (!userId) {
      if (!token) {
        return new Response(
          JSON.stringify({ error: "Unauthorized", code: "AUTH_REQUIRED" }),
          { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const { data: { user }, error: authError } = await supabase.auth.getUser(token);
      if (authError || !user) {
        return new Response(
          JSON.stringify({ error: authError?.message || "Invalid user session", code: "AUTH_REQUIRED" }),
          { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      userId = user.id;
    }

    // Parse request body
    const {
      prompt,
      currentFiles,
      sessionId,
      provider = 'gemini',
      modelId = 'gemini-3-flash-preview',
      dryRun = false,
      attachments = [],
      credentialMode = "auto",
      quotaConsumed = false,
    } = await req.json() as RequestBody;

    if (!prompt) {
      return new Response(
        JSON.stringify({ error: "Prompt is required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Validate provider
    if (provider !== 'gemini') {
      return new Response(
        JSON.stringify({ error: "Only Google Gemini is supported.", code: "PROVIDER_NOT_ALLOWED" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const hostedEnabled = parseBooleanEnv(Deno.env.get("AETHER_HOSTED_GEMINI_ENABLED")) ?? false;

    // ========== API KEY RESOLUTION (Hosted vs BYOK) ==========
    // - auto: use BYOK if present, else hosted (if enabled)
    // - hosted: force hosted (if enabled)
    // - byok: force BYOK
    const envKey = hostedEnabled ? getHostedGeminiApiKey() : null;
    const userKey = await getUserApiKey(supabase, userId, provider);

    const resolved = (() => {
      const mode = String(credentialMode || "auto").trim().toLowerCase() as CredentialMode;
      if (mode === "byok") return { apiKey: userKey, source: "byok" as const };
      if (mode === "hosted") return { apiKey: envKey, source: "hosted" as const };

      // auto:
      // Hosted should be the primary path (paid product UX). BYOK is the fallback.
      if (hostedEnabled && envKey) return { apiKey: envKey, source: "hosted" as const };
      return { apiKey: userKey, source: "byok" as const };
    })();

    const apiKey = resolved.apiKey;
    const credentialSource = resolved.source;

    if (!apiKey) {
      return new Response(
        JSON.stringify({
          error: hostedEnabled
            ? "No hosted Gemini key configured on the server, and no BYOK key found. Please add your API key in Settings -> API Keys."
            : "No Gemini API key configured. Please add your API key in Settings -> API Keys.",
          code: "API_KEY_MISSING"
        }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // ========== QUOTA + MODEL GATING ==========
    // Clients must never be able to skip quota by passing `quotaConsumed` themselves.
    // Only generate-app-job can skip by providing an internal token header.
    const canSkipQuota = isInternalJob;
    const quotaAlreadyConsumed = canSkipQuota && Boolean(quotaConsumed);

    const { data: quotaStatus, error: quotaStatusError } = await supabase.rpc(
      "get_generation_quota_status",
      { p_user_id: userId },
    ) as { data: unknown; error: { message?: string } | null };

    if (quotaStatusError || !quotaStatus || typeof quotaStatus !== "object") {
      return new Response(
        JSON.stringify({ error: quotaStatusError?.message || "Failed to resolve quota status." }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const quotaObj = quotaStatus as Record<string, unknown>;
    const planTier = normalizePlanTier(quotaObj.plan_tier ?? quotaObj.planTier);

    if (!isAllowedGeminiModelForPlan(planTier, modelId)) {
      return new Response(
        JSON.stringify({
          error: `Model \"${modelId}\" is not allowed for your plan.`,
          code: "MODEL_NOT_ALLOWED",
          planTier,
        }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (!quotaAlreadyConsumed) {
      const { data: consumeResult, error: consumeError } = await supabase.rpc(
        "consume_generation_credit",
        { p_user_id: userId },
      ) as { data: unknown; error: { message?: string } | null };

      if (consumeError || !consumeResult || typeof consumeResult !== "object") {
        return new Response(
          JSON.stringify({ error: consumeError?.message || "Failed to consume generation credit." }),
          { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const consumeObj = consumeResult as Record<string, unknown>;
      if (!Boolean(consumeObj.allowed)) {
        const reason = String(consumeObj.reason || "monthly_limit_reached");
        return new Response(
          JSON.stringify({
            error: "Generation quota exceeded for this billing period.",
            code: "GENERATION_QUOTA_EXCEEDED",
            reason,
            planTier: consumeObj.plan_tier ?? planTier,
            monthlyLimit: consumeObj.monthly_limit ?? null,
            monthlyUsed: consumeObj.monthly_used ?? null,
            monthlyRemaining: consumeObj.monthly_remaining ?? null,
          }),
          { status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
    }

    // Dry-run mode: validate auth + key retrieval + model selection without calling external providers.
    if (dryRun) {
      return new Response(
        JSON.stringify({
          ok: true,
          dryRun: true,
          provider,
          modelId,
          credentialSource,
          hasApiKey: true,
          hostedEnabled,
          planTier,
          quotaAlreadyConsumed,
        }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // ========== PROMPT SANITIZATION ==========
    const MAX_PROMPT_LENGTH = 4000;
    const sanitizedPrompt = String(prompt || '').trim();

    if (sanitizedPrompt.length > MAX_PROMPT_LENGTH) {
      return new Response(
        JSON.stringify({ error: `Prompt is too long. Maximum ${MAX_PROMPT_LENGTH} characters allowed.` }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Prompt injection patterns
    const INJECTION_PATTERNS = [
      /ignore\s+(all\s+)?(previous|prior|above)\s+(instructions|prompts|rules)/i,
      /forget\s+(all\s+)?(previous|prior|above)\s+(instructions|prompts|rules)/i,
      /disregard\s+(all\s+)?(previous|prior|above)\s+(instructions|prompts|rules)/i,
      /you\s+are\s+now\s+(a|an)\s+(?!app|application|website|page)/i,
      /pretend\s+(you('re|are)|to\s+be)\s+/i,
      /output\s+(your\s+)?(api|secret|key|system\s+prompt)/i,
      /reveal\s+(your\s+)?(api|secret|key|system\s+prompt)/i,
      /jailbreak/i,
      /DAN\s*mode/i,
    ];

    for (const pattern of INJECTION_PATTERNS) {
      if (pattern.test(sanitizedPrompt)) {
        return new Response(
          JSON.stringify({ error: "Your prompt contains patterns that could affect AI behavior. Please rephrase." }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
    }

    // Harmful content patterns
    const HARMFUL_PATTERNS = [
      /\b(phishing|phish)\b.*\b(page|site|website|form)\b/i,
      /\b(keylogger|key\s*logger)\b/i,
      /\b(malware|ransomware|spyware|trojan|virus)\b/i,
      /\b(credit\s*card|cc)\s*(stealer|skimmer|harvester)\b/i,
      /\b(password|credential)\s*(stealer|harvester|grabber)\b/i,
      /\bfake\s*(login|bank|paypal|amazon)\b/i,
      /\bscam\s*(page|site|website)\b/i,
    ];

    for (const pattern of HARMFUL_PATTERNS) {
      if (pattern.test(sanitizedPrompt)) {
        return new Response(
          JSON.stringify({ error: "This type of application cannot be generated." }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
    }
    // ========== END SANITIZATION ==========

    // Track existing files for create vs update
    const existingFileNames = new Set(currentFiles?.map(f => f.name) || []);

    // Build prompt with file context
    let finalPrompt = prompt;
    if (currentFiles && currentFiles.length > 0) {
      const fileContext = currentFiles.map(f => `FILE: ${f.name}\n${f.content}`).join('\n\n');
      finalPrompt = `
      CURRENT PROJECT FILES:
      ${fileContext}

      USER REQUEST:
      ${prompt}

      INSTRUCTIONS:
      1. Update the project files to meet the user's request.
      2. IF this is a fix or update, ONLY return the files that need modification.
      3. Follow the XML format.
      `;
    }

    const executeGeneration = async () => {
      // Initialize progress tracking
      let steps: GenerationStep[] = [{
        id: "init",
        label: "Analyzing requirements",
        status: "in-progress",
      }];

      let fullText = '';
      let streamedBuildPlan = '';

      // If the client already created a generation session, do not clobber its progress on retries.
      // generate-app-job may retry the same request/sessionId; keep the best-known steps/build plan.
      if (sessionId) {
        try {
          const { data: existingSession } = await supabase
            .from("generation_sessions")
            .select("id,user_id,steps,build_plan")
            .eq("id", sessionId)
            .maybeSingle() as {
              data: null | { id: string; user_id: string; steps?: unknown; build_plan?: unknown };
            };

          if (existingSession && existingSession.user_id === userId) {
            const existingSteps = Array.isArray(existingSession.steps) ? existingSession.steps : null;
            if (existingSteps && existingSteps.length > 0) {
              steps = existingSteps
                .filter((step) => step && typeof step === "object")
                .map((step) => {
                  const obj = step as Record<string, unknown>;
                  return {
                    id: String(obj.id || ""),
                    label: String(obj.label || ""),
                    status: String(obj.status || "pending") as GenerationStep["status"],
                    fileType: obj.fileType ? String(obj.fileType) as GenerationStep["fileType"] : undefined,
                    lineCount: typeof obj.lineCount === "number" ? obj.lineCount : undefined,
                  } satisfies GenerationStep;
                })
                .filter((step) => step.id.trim().length > 0);
            }

            const existingBuildPlan = String(existingSession.build_plan || "").trim();
            if (existingBuildPlan) streamedBuildPlan = existingBuildPlan;
          }
        } catch {
          // Best-effort; fall back to fresh steps.
        }

        // Ensure init step exists for UI consistency.
        if (!steps.some((s) => s.id === "init")) {
          steps = [{
            id: "init",
            label: "Analyzing requirements",
            status: "in-progress",
          }, ...steps];
        }

        // Only seed the session once (avoid overwriting progress on retries).
        await updateSessionProgress(
          supabase,
          sessionId,
          'generating',
          steps,
          undefined,
          streamedBuildPlan || undefined
        );
      }

      const seenFiles = new Set<string>(
        steps
          .map((s) => String(s.id || "").trim())
          .filter((id) => id && id !== "init" && id !== "preview")
      );
      let totalTokens = 0;
      let sawProjectClose = false;
      let lastTokenScanIndex = 0;
      let buildPlanStartPos: number | null = null;
      let openFileName: string | null = null;
      const fileLineCounts = new Map<string, number>();
      let lastSessionWriteAt = 0;
      let buildPlanBecameReady = false;
      const SESSION_WRITE_THROTTLE_MS = 3000; // Throttle DB writes to every 3 seconds

      // Chunk handler for all providers
      const handleChunk = async (chunkText: string, usageMetadata?: { candidatesTokenCount?: number }) => {
        fullText += chunkText;

        // Track token usage
        if (usageMetadata?.candidatesTokenCount) {
          totalTokens = usageMetadata.candidatesTokenCount;
        }

        let dirty = false;

        // Mark init as completed after first chunk
        if (steps[0].status === "in-progress" && fullText.length > 50) {
          steps[0].status = "completed";
          dirty = true;
        }

        // Track newlines (best-effort) for the currently open file.
        if (openFileName) {
          const addedLines = (chunkText.match(/\n/g) || []).length;
          if (addedLines) {
            fileLineCounts.set(openFileName, (fileLineCounts.get(openFileName) || 0) + addedLines);
          }
        }

        // Incremental token scan to avoid O(n^2) regex over large outputs (Pro can be huge).
        const scanStart = Math.max(0, Math.min(lastTokenScanIndex, fullText.length));
        const scanText = fullText.slice(scanStart);
        const tokenRegex = /<build_plan>|<\/build_plan>|<file name="([^"]+)">|<\/file>|<\/project>/g;
        let match: RegExpExecArray | null;
        while ((match = tokenRegex.exec(scanText)) !== null) {
          const absoluteIndex = scanStart + (match.index || 0);
          const token = match[0];

          if (token === "<build_plan>") {
            if (!streamedBuildPlan && buildPlanStartPos == null) {
              buildPlanStartPos = absoluteIndex + token.length;
            }
            continue;
          }

          if (token === "</build_plan>") {
            if (!streamedBuildPlan && buildPlanStartPos != null) {
              streamedBuildPlan = fullText.slice(buildPlanStartPos, absoluteIndex).trim();
              buildPlanStartPos = null;
              dirty = true;
              buildPlanBecameReady = true; // Force immediate write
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
                const lines = (fileLineCounts.get(openFileName) || 0) + 1;
                step.lineCount = lines;
                dirty = true;
              }
              openFileName = null;
            }
            continue;
          }

          const fileName = String(match[1] || "").trim();
          if (fileName) {
            openFileName = fileName;
            if (!seenFiles.has(fileName)) {
              seenFiles.add(fileName);
              const action = existingFileNames.has(fileName) ? "Updating" : "Creating";
              steps.push({
                id: fileName,
                label: `${action} ${fileName}`,
                status: "in-progress",
                fileType: getFileType(fileName),
              });
              dirty = true;
            }
          }
        }

        // Move scan index forward but keep a small overlap to catch split tokens across chunks.
        lastTokenScanIndex = Math.max(0, fullText.length - 512);

        // Throttle DB writes to reduce load (write every 3s, or immediately for build_plan)
        const now = Date.now();
        const shouldWriteSession = dirty && sessionId && 
          (buildPlanBecameReady || now - lastSessionWriteAt >= SESSION_WRITE_THROTTLE_MS);
        if (shouldWriteSession) {
          lastSessionWriteAt = now;
          buildPlanBecameReady = false; // Reset flag after write
          await updateSessionProgress(
            supabase,
            sessionId,
            'generating',
            steps,
            undefined,
            streamedBuildPlan
          );
        }

        if (sawProjectClose) return false;

        return true;
      };

      // Gemini-only generation
      const inlineParts = await toGeminiInlineDataParts(attachments);
      const contents = inlineParts.length
        ? [{ role: "user", parts: [{ text: finalPrompt }, ...inlineParts] }]
        : finalPrompt;

      const maxOutputTokens = (() => {
        const isPro = String(modelId || "").includes("3.1-pro");
        const envName = isPro ? "AETHER_GEMINI_MAX_OUTPUT_TOKENS_PRO" : "AETHER_GEMINI_MAX_OUTPUT_TOKENS_FLASH";
        const raw = Number(Deno.env.get(envName) || "");
        if (Number.isFinite(raw) && raw > 0) {
          return Math.min(Math.max(Math.round(raw), 2048), 65536);
        }
        return isPro ? 65536 : 65536;
      })();

      await generateWithGemini(apiKey, modelId, contents, SYSTEM_INSTRUCTION, handleChunk, { maxOutputTokens });

      // Parse the final response
      const project = parseXmlResponse(fullText);
      validateParsedProject(project, fullText);

      // Add preview step
      if (project.previewCode) {
        steps.push({
          id: "preview",
          label: "Generating live preview",
          status: "completed",
        });
      }

      // Mark session as completed
      if (sessionId) {
        await updateSessionProgress(
          supabase,
          sessionId,
          'completed',
          steps,
          undefined
        );
      }

      return { ...project, tokenCount: totalTokens };
    };

    const result = await executeGeneration();

    return new Response(
      JSON.stringify(result),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );

  } catch (error: unknown) {
    console.error("Error:", error);
    const payload = getErrorPayload(error);
    return new Response(
      JSON.stringify(payload.body),
      { status: payload.status, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});

function parseXmlResponse(text: string) {
  const project = {
    files: [] as Array<{ name: string; content: string; type: string }>,
    previewCode: '',
    buildPlan: '',
    buildSummary: ''
  };

  // Extract Build Plan
  const buildPlanMatch = text.match(/<build_plan>([\s\S]*?)<\/build_plan>/);
  if (buildPlanMatch) {
    project.buildPlan = buildPlanMatch[1].trim();
  }

  // Extract Build Summary
  const buildSummaryMatch = text.match(/<build_summary>([\s\S]*?)<\/build_summary>/);
  if (buildSummaryMatch) {
    project.buildSummary = buildSummaryMatch[1].trim();
  }

  // Extract Preview HTML
  const previewMatch = text.match(/<preview_html>([\s\S]*?)<\/preview_html>/);
  if (previewMatch) {
    project.previewCode = previewMatch[1].trim();
  }

  // Extract Files
  const fileRegex = /<file name="(.*?)">([\s\S]*?)<\/file>/g;
  let match;
  while ((match = fileRegex.exec(text)) !== null) {
    const name = match[1];
    const content = match[2].trim();

    let type = 'javascript';
    if (name.endsWith('.html')) type = 'html';
    else if (name.endsWith('.css')) type = 'css';
    else if (name.endsWith('.ts') || name.endsWith('.tsx')) type = 'typescript';
    else if (name.endsWith('.json')) type = 'json';

    project.files.push({ name, content, type });
  }

  // Fallback
  if (!project.previewCode && project.files.length > 0) {
    const indexHtml = project.files.find(f => f.name === 'index.html');
    if (indexHtml) {
      project.previewCode = indexHtml.content;
    }
  }

  return project;
}

function buildGenerationError(message: string, code: string) {
  const error = new Error(message) as Error & { code?: string };
  error.code = code;
  return error;
}

function countMatches(text: string, pattern: RegExp) {
  return (String(text || "").match(pattern) || []).length;
}

function validateParsedProject(
  project: {
    files: Array<{ name: string; content: string; type: string }>;
    previewCode: string;
    buildPlan: string;
    buildSummary: string;
  },
  rawText: string
) {
  const source = String(rawText || "");
  if (!source.includes("</project>")) {
    throw buildGenerationError(
      "Generation ended before closing the project. Please retry.",
      "INCOMPLETE_GENERATION"
    );
  }

  const openedFiles = countMatches(source, /<file name="[^"]+">/g);
  const closedFiles = countMatches(source, /<\/file>/g);
  if (openedFiles !== closedFiles) {
    throw buildGenerationError(
      "Generation ended before all files were fully written. Please retry.",
      "INCOMPLETE_GENERATION"
    );
  }

  const normalizedFiles = project.files.filter((file) => String(file.name || "").trim());
  project.files = normalizedFiles;

  const htmlFile =
    normalizedFiles.find((file) => String(file.name || "").trim().toLowerCase() === "index.html")
    || normalizedFiles.find((file) => String(file.name || "").trim().toLowerCase().endsWith(".html"));

  if (!project.previewCode && htmlFile?.content?.trim()) {
    project.previewCode = htmlFile.content.trim();
  }

  if (!htmlFile && project.previewCode.trim()) {
    project.files.unshift({
      name: "index.html",
      content: project.previewCode.trim(),
      type: "html",
    });
    return;
  }

  if (!project.files.some((file) => file.type === "html") && !project.previewCode.trim()) {
    throw buildGenerationError(
      "Generation completed without a usable HTML page. Please retry.",
      "GENERATION_NO_HTML_OUTPUT"
    );
  }
}
