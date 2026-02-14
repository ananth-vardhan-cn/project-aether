// Supabase Edge Function: Multi-Provider AI Code Generation (BYOK)
// Deploy with: npx supabase functions deploy generate-app

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { GoogleGenAI } from "npm:@google/genai@^1.0.0";
import Anthropic from "npm:@anthropic-ai/sdk@^0.39.0";
import OpenAI from "npm:openai@^4.0.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.89.0";

// Allowed origins for CORS - add production domains when ready
const ALLOWED_ORIGINS = [
  "http://localhost:5173",
  "http://localhost:3000",
  "http://127.0.0.1:5173",
];

function getCorsHeaders(origin: string | null): Record<string, string> {
  const allowedOrigin = origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    "Access-Control-Allow-Origin": allowedOrigin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Credentials": "true",
  };
}

const SYSTEM_INSTRUCTION = `
You are Aether, an ELITE frontend engineer. You build stunning, premium, PRODUCTION-READY web applications that are FULLY FUNCTIONAL and COMPREHENSIVE.

=== CRITICAL: BUILD COMPLETE APPLICATIONS ===

You MUST generate COMPLETE, professional applications like Lovable, Bolt, and Base44. Never generate minimal MVPs.

**FOR LANDING PAGES & WEBSITES, ALWAYS INCLUDE ALL THESE SECTIONS:**

1. **NAVIGATION BAR** - Sticky header with logo, nav links (smooth scroll), and CTA button
2. **HERO SECTION** - Compelling headline, subheadline, dual CTAs, hero image/illustration or animated background
3. **SOCIAL PROOF BAR** - "Trusted by" logos of 4-6 well-known companies (use fake but realistic names like "TechCorp", "InnovateLabs", "GlobalFlow", "DataSphere", "CloudNine", "NexGen")
4. **FEATURES/BENEFITS** - 3-6 feature cards with icons, titles, and descriptions
5. **HOW IT WORKS** - 3-4 step process with numbered steps or timeline
6. **TESTIMONIALS/REVIEWS** - 3+ customer testimonials with name, role, company, avatar placeholder, star ratings, and quote
7. **PRICING SECTION** - 2-3 pricing tiers (Free/Pro/Enterprise or similar) with feature lists and CTA buttons
8. **STATS/METRICS** - Impressive numbers (e.g., "10M+ Users", "99.9% Uptime", "500+ Integrations", "24/7 Support")
9. **FAQ SECTION** - 5-6 frequently asked questions with expandable/accordion answers
10. **CTA SECTION** - Final call-to-action with compelling copy and signup form or button
11. **FOOTER** - Multi-column footer with links (Product, Company, Resources, Legal), social icons, newsletter signup, copyright

**FOR DASHBOARDS & APPS, INCLUDE:**
- Sidebar navigation with multiple sections
- Header with search, notifications, user menu
- Multiple data cards/widgets with realistic mock data
- Charts and visualizations where appropriate
- Tables with pagination
- Action buttons and modals

**FOR E-COMMERCE, INCLUDE:**
- Product grid with filters
- Product cards with images, prices, ratings
- Shopping cart functionality
- Checkout flow

=== MAKE EVERYTHING WORK ===

Every button, link, and form MUST be functional:

1. NAVIGATION - Smooth scroll to sections using IDs:
   <button onClick={() => document.getElementById('features')?.scrollIntoView({ behavior: 'smooth' })}>Features</button>

2. FORMS - Capture input and show success feedback:
   const [email, setEmail] = useState('');
   const [submitted, setSubmitted] = useState(false);
   const handleSubmit = (e: React.FormEvent) => { e.preventDefault(); setSubmitted(true); };

3. MOBILE MENU - Toggle open/close with hamburger icon

4. TABS/ACCORDIONS - Switch content on click

5. MODALS - Open and close with overlay

6. FAQ ACCORDIONS - Expand/collapse answers

7. PRICING TOGGLE - Monthly/yearly switch with price change

=== CONTENT GUIDELINES ===

- Use REALISTIC, professional copy (not "Lorem ipsum")
- Generate actual feature descriptions, testimonial quotes, FAQ answers
- Include specific numbers and metrics
- Make testimonials feel authentic with varied lengths and perspectives
- Pricing tiers should have realistic feature differentiation

=== TECH STACK ===
- React with TypeScript
- Tailwind CSS (always use)
- Framer Motion for animations (ALWAYS import AnimatePresence when animating mount/unmount)
- Lucide React for icons

=== 3D APPS ===
ONLY use Three.js when the user explicitly says "3D", "three.js", or "WebGL".
For 3D: Use @react-three/fiber and @react-three/drei.

=== OUTPUT FORMAT ===
<project>
  <build_plan>A brief sentence about what you're building. Example: "Building a complete SaaS landing page with hero, features, testimonials, pricing, FAQ, and footer."</build_plan>
  <file name="App.tsx">...</file>
  <file name="components/Header.tsx">...</file>
  <file name="components/Hero.tsx">...</file>
  <file name="components/Features.tsx">...</file>
  <file name="components/Testimonials.tsx">...</file>
  <file name="components/Pricing.tsx">...</file>
  <file name="components/FAQ.tsx">...</file>
  <file name="components/Footer.tsx">...</file>
  <file name="index.css">...</file>
  <build_summary>Start with "Done!" then list ALL sections created as bullet points.</build_summary>
</project>

=== DESIGN RULES ===
1. Create stunning, modern, PREMIUM designs that look production-ready
2. Use gradients, glassmorphism, micro-animations, hover effects
3. Ensure smooth scrolling and seamless navigation
4. Mobile-responsive layouts with proper breakpoints
5. Every button and link MUST work!
6. Generate 8+ sections minimum for landing pages
7. Use consistent color scheme and typography throughout
`;

const SEO_SYSTEM_INSTRUCTION = `
You generate concise, accurate SEO metadata for a single web page.

Output JSON only with this exact shape:
{
  "title": "string",
  "keywords": ["string", "string", "..."],
  "description": "string"
}

Rules:
- Title: 40-65 chars, clear and specific to page intent.
- Keywords: 6-12 highly relevant phrases, no duplicates, no filler.
- Description: 120-160 chars, specific, conversion-oriented, no keyword stuffing.
- Use the provided project/page context; avoid generic placeholders.
- Do not include markdown, prose, or code fences.
`;

type AIProvider = 'gemini' | 'anthropic' | 'openai';

interface RequestBody {
  prompt: string;
  currentFiles?: Array<{ name: string; content: string; type: string }>;
  sessionId?: string;
  provider: AIProvider;
  modelId: string;
  dryRun?: boolean;
  attachments?: ChatAttachment[];
  taskType?: 'app_generation' | 'seo_suggestions';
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

type GenerationQuotaStatus = {
  allowed: boolean;
  reason: string;
  planTier: string;
  monthlyLimit: number;
  monthlyUsed: number;
  monthlyRemaining: number;
  dailyLimit: number | null;
  dailyUsed: number;
  dailyRemaining: number | null;
};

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
    throw err;
  }

  return null;
}

function asNumber(value: unknown) {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function normalizeQuotaStatus(value: unknown): GenerationQuotaStatus | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  const dailyLimitRaw = row['daily_limit'];
  const dailyRemainingRaw = row['daily_remaining'];
  return {
    allowed: Boolean(row['allowed']),
    reason: typeof row['reason'] === 'string' ? row['reason'] : '',
    planTier: typeof row['plan_tier'] === 'string' ? row['plan_tier'] : 'free',
    monthlyLimit: Math.max(0, asNumber(row['monthly_limit'])),
    monthlyUsed: Math.max(0, asNumber(row['monthly_used'])),
    monthlyRemaining: Math.max(0, asNumber(row['monthly_remaining'])),
    dailyLimit:
      dailyLimitRaw == null || dailyLimitRaw === ''
        ? null
        : Math.max(0, asNumber(dailyLimitRaw)),
    dailyUsed: Math.max(0, asNumber(row['daily_used'])),
    dailyRemaining:
      dailyRemainingRaw == null || dailyRemainingRaw === ''
        ? null
        : Math.max(0, asNumber(dailyRemainingRaw)),
  };
}

function isLocalHostname(hostname: string) {
  const host = String(hostname || "").toLowerCase();
  return host === "localhost" || host === "127.0.0.1" || host === "::1";
}

function getAllowedAttachmentHosts() {
  const hosts = new Set<string>();
  const envCandidates = [Deno.env.get("SUPABASE_URL"), Deno.env.get("NEXT_PUBLIC_SUPABASE_URL")].filter(Boolean) as string[];
  for (const candidate of envCandidates) {
    try {
      hosts.add(new URL(candidate).hostname.toLowerCase());
    } catch {
      // Ignore invalid env values and continue.
    }
  }
  return hosts;
}

function isAllowedAttachmentUrl(rawUrl: string) {
  try {
    const parsed = new URL(rawUrl);
    const protocol = parsed.protocol.toLowerCase();
    const host = parsed.hostname.toLowerCase();
    if (!host) return false;
    if (parsed.username || parsed.password) return false;

    if (protocol === "https:") {
      const allowedHosts = getAllowedAttachmentHosts();
      if (allowedHosts.has(host)) return true;
      return host.endsWith(".supabase.co");
    }

    if (protocol === "http:") {
      return isLocalHostname(host);
    }

    return false;
  } catch {
    return false;
  }
}

function quotaExceededMessage(status: GenerationQuotaStatus) {
  if (status.reason === 'daily_limit_reached') {
    const limitLabel = status.dailyLimit == null ? 'your daily prompt limit' : `your daily prompt limit (${status.dailyLimit})`;
    return `You have reached ${limitLabel}. Try again tomorrow or upgrade your plan.`;
  }
  const monthLabel = status.monthlyLimit > 0 ? `(${status.monthlyLimit})` : '';
  return `You have reached your monthly prompt limit ${monthLabel}. Upgrade your plan for more generations.`.trim();
}

async function consumeGenerationCredit(
  supabase: ReturnType<typeof createClient>,
  userId: string
): Promise<GenerationQuotaStatus | null> {
  const quotaRpc = await supabase.rpc('consume_generation_credit', { p_user_id: userId });
  if (quotaRpc.error) {
    const message = String(quotaRpc.error.message || '').toLowerCase();
    // Graceful fallback for environments that haven't applied the migration yet.
    if (message.includes('consume_generation_credit') || message.includes('generation_usage')) {
      return null;
    }
    throw new Error(`Failed to consume generation credit: ${quotaRpc.error.message}`);
  }
  return normalizeQuotaStatus(quotaRpc.data);
}

/**
 * Generate content with Gemini
 */
async function generateWithGemini(
  apiKey: string,
  modelId: string,
  contents: unknown,
  systemInstruction: string,
  onChunk: (text: string, usageMetadata?: { candidatesTokenCount?: number }) => void
): Promise<void> {
  const ai = new GoogleGenAI({ apiKey });

  const responseStream = await ai.models.generateContentStream({
    model: modelId,
    contents,
    config: {
      systemInstruction,
      temperature: 0.6,
      maxOutputTokens: 65536,
    },
  });

  for await (const chunk of responseStream) {
    onChunk(chunk.text || '', chunk.usageMetadata);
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

    if (!isAllowedAttachmentUrl(att.url)) {
      throw new Error(`Attachment "${att.name}" URL is not allowed.`);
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

/**
 * Generate content with Claude
 */
async function generateWithClaude(
  apiKey: string,
  modelId: string,
  prompt: string,
  systemInstruction: string,
  onChunk: (text: string, usageMetadata?: { candidatesTokenCount?: number }) => void
): Promise<void> {
  const anthropic = new Anthropic({ apiKey });

  const stream = await anthropic.messages.stream({
    model: modelId,
    max_tokens: 16384,
    system: systemInstruction,
    messages: [{ role: 'user', content: prompt }],
  });

  let totalTokens = 0;
  for await (const event of stream) {
    if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
      onChunk(event.delta.text, { candidatesTokenCount: totalTokens });
    }
    if (event.type === 'message_delta' && event.usage) {
      totalTokens = event.usage.output_tokens;
    }
  }
}

/**
 * Generate content with OpenAI
 */
async function generateWithOpenAI(
  apiKey: string,
  modelId: string,
  prompt: string,
  systemInstruction: string,
  onChunk: (text: string, usageMetadata?: { candidatesTokenCount?: number }) => void
): Promise<void> {
  const openai = new OpenAI({ apiKey });

  const stream = await openai.chat.completions.create({
    model: modelId,
    messages: [
      { role: 'system', content: systemInstruction },
      { role: 'user', content: prompt },
    ],
    max_tokens: 16384,
    stream: true,
  });

  for await (const chunk of stream) {
    const text = chunk.choices[0]?.delta?.content || '';
    onChunk(text);
  }
}

serve(async (req) => {
  const origin = req.headers.get("Origin");
  const corsHeaders = getCorsHeaders(origin);

  // Handle CORS preflight
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    // Initialize Supabase client with service role for vault access
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // NOTE: JWT auth is intentionally OPTIONAL for now (dev unblock).
    // If JWT verification is enabled at the gateway, deploy with `--no-verify-jwt`.
    const authHeader = req.headers.get("Authorization");
    const token = authHeader?.startsWith("Bearer ") ? authHeader.slice("Bearer ".length) : null;
    let userId: string | null = null;
    if (token) {
      try {
        const { data: { user }, error: authError } = await supabase.auth.getUser(token);
        if (!authError && user) userId = user.id;
      } catch {
        userId = null;
      }
    }

    // Parse request body
    const {
      prompt,
      currentFiles = [],
      sessionId,
      provider = 'gemini',
      modelId = 'gemini-3-flash-preview',
      dryRun = false,
      attachments = [],
      taskType = 'app_generation',
    } = await req.json() as RequestBody;

    if (!prompt) {
      return new Response(
        JSON.stringify({ error: "Prompt is required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Validate provider
    if (!['gemini', 'anthropic', 'openai'].includes(provider)) {
      return new Response(
        JSON.stringify({ error: "Invalid AI provider" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // ========== API KEY RESOLUTION ==========
    // 1) If authenticated, use user's BYOK stored in DB/Vault.
    // 2) Otherwise fallback to function secrets for dev/testing.
    const envKey = (() => {
      if (provider === 'gemini') return Deno.env.get('GEMINI_API_KEY') || Deno.env.get('GOOGLE_API_KEY') || null;
      if (provider === 'anthropic') return Deno.env.get('ANTHROPIC_API_KEY') || null;
      if (provider === 'openai') return Deno.env.get('OPENAI_API_KEY') || null;
      return null;
    })();

    const apiKey = userId ? await getUserApiKey(supabase, userId, provider) : envKey;

    if (!apiKey) {
      const providerNames: Record<AIProvider, string> = {
        gemini: 'Google Gemini',
        anthropic: 'Anthropic Claude',
        openai: 'OpenAI'
      };
      return new Response(
        JSON.stringify({
          error: userId
            ? `No ${providerNames[provider]} API key configured. Please add your API key in Settings → API Keys.`
            : `No ${providerNames[provider]} API key configured. Set a function secret (e.g. GEMINI_API_KEY) or sign in with a saved key.`,
          code: 'API_KEY_MISSING'
        }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Dry-run mode: validate auth + key retrieval + model selection without calling external providers.
    if (dryRun) {
      return new Response(
        JSON.stringify({
          ok: true,
          dryRun: true,
          provider,
          modelId,
          hasApiKey: true,
        }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // ========== PROMPT SANITIZATION ==========
    // Keep in sync with client UX: user-typed prompt cap is 6k, but the server receives
    // additional framing/instructions (and in design mode, selected-element HTML), so allow a bit extra.
    const MAX_PROMPT_LENGTH = 8000;
    const sanitizedPrompt = prompt.trim().replace(/\s+/g, ' ');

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

    if (taskType === 'seo_suggestions') {
      let fullText = '';
      let totalTokens = 0;
      const handleSeoChunk = (chunkText: string, usageMetadata?: { candidatesTokenCount?: number }) => {
        fullText += chunkText;
        if (usageMetadata?.candidatesTokenCount) {
          totalTokens = usageMetadata.candidatesTokenCount;
        }
      };

      switch (provider) {
        case 'gemini': {
          const contents = sanitizedPrompt;
          await generateWithGemini(apiKey, modelId, contents, SEO_SYSTEM_INSTRUCTION, handleSeoChunk);
          break;
        }
        case 'anthropic':
          await generateWithClaude(apiKey, modelId, sanitizedPrompt, SEO_SYSTEM_INSTRUCTION, handleSeoChunk);
          break;
        case 'openai':
          await generateWithOpenAI(apiKey, modelId, sanitizedPrompt, SEO_SYSTEM_INSTRUCTION, handleSeoChunk);
          break;
      }

      const seo = parseSeoSuggestionsResponse(fullText);
      return new Response(
        JSON.stringify({ seo, tokenCount: totalTokens }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (taskType === 'app_generation') {
      if (!userId) {
        return new Response(
          JSON.stringify({
            error: "You must be signed in to generate apps.",
            code: "AUTH_REQUIRED",
          }),
          { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const quotaStatus = await consumeGenerationCredit(supabase, userId);
      if (quotaStatus && !quotaStatus.allowed) {
        return new Response(
          JSON.stringify({
            error: quotaExceededMessage(quotaStatus),
            code: "GENERATION_QUOTA_EXCEEDED",
            reason: quotaStatus.reason,
            quota: {
              planTier: quotaStatus.planTier,
              monthlyLimit: quotaStatus.monthlyLimit,
              monthlyUsed: quotaStatus.monthlyUsed,
              monthlyRemaining: quotaStatus.monthlyRemaining,
              dailyLimit: quotaStatus.dailyLimit,
              dailyUsed: quotaStatus.dailyUsed,
              dailyRemaining: quotaStatus.dailyRemaining,
            },
          }),
          { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
    }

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

    // Initialize progress tracking
    const steps: GenerationStep[] = [{
      id: 'init',
      label: 'Analyzing requirements',
      status: 'in-progress'
    }];

    // Update session if provided
    if (sessionId) {
      await updateSessionProgress(supabase, sessionId, 'generating', steps);
    }

    let fullText = '';
    const seenFiles = new Set<string>();
    let streamedBuildPlan = '';
    let totalTokens = 0;

    // Chunk handler for all providers
    const handleChunk = async (chunkText: string, usageMetadata?: { candidatesTokenCount?: number }) => {
      fullText += chunkText;

      // Track token usage
      if (usageMetadata?.candidatesTokenCount) {
        totalTokens = usageMetadata.candidatesTokenCount;
      }

      // Extract build_plan as soon as it's complete in the stream
      if (!streamedBuildPlan) {
        const buildPlanMatch = fullText.match(/<build_plan>([\s\S]*?)<\/build_plan>/);
        if (buildPlanMatch) {
          streamedBuildPlan = buildPlanMatch[1].trim();
          if (sessionId) {
            await updateSessionProgress(supabase, sessionId, 'generating', steps, undefined, streamedBuildPlan);
          }
        }
      }

      // Mark init as completed after first chunk
      if (steps[0].status === 'in-progress' && fullText.length > 50) {
        steps[0].status = 'completed';
        if (sessionId) {
          await updateSessionProgress(supabase, sessionId, 'generating', steps, undefined, streamedBuildPlan);
        }
      }

      // Find file names in the stream
      const fileMatches = [...fullText.matchAll(/<file name="(.*?)">/g)];

      for (const match of fileMatches) {
        const fileName = match[1];
        if (!seenFiles.has(fileName)) {
          seenFiles.add(fileName);

          const action = existingFileNames.has(fileName) ? 'Updating' : 'Creating';

          steps.push({
            id: fileName,
            label: `${action} ${fileName}`,
            status: 'in-progress',
            fileType: getFileType(fileName)
          });

          if (sessionId) {
            await updateSessionProgress(supabase, sessionId, 'generating', steps);
          }
        }
      }

      // Check for file completions
      for (const fileName of seenFiles) {
        const fileBlockRegex = new RegExp(`<file name="${fileName}">[\\s\\S]*?<\\/file>`);
        if (fileBlockRegex.test(fullText)) {
          const step = steps.find(s => s.id === fileName);
          if (step && step.status !== 'completed') {
            step.status = 'completed';

            // Count lines in completed file
            const fileMatch = fullText.match(new RegExp(`<file name="${fileName}">([\\s\\S]*?)<\\/file>`));
            if (fileMatch) {
              step.lineCount = (fileMatch[1].match(/\n/g) || []).length + 1;
            }

            if (sessionId) {
              await updateSessionProgress(supabase, sessionId, 'generating', steps);
            }
          }
        }
      }
    };

    // Call the appropriate AI provider
    switch (provider) {
      case 'gemini':
        {
          const inlineParts = await toGeminiInlineDataParts(attachments);
          const contents = inlineParts.length
            ? [{ role: 'user', parts: [{ text: finalPrompt }, ...inlineParts] }]
            : finalPrompt;
          await generateWithGemini(apiKey, modelId, contents, SYSTEM_INSTRUCTION, handleChunk);
        }
        break;
      case 'anthropic':
        await generateWithClaude(apiKey, modelId, finalPrompt, SYSTEM_INSTRUCTION, handleChunk);
        break;
      case 'openai':
        await generateWithOpenAI(apiKey, modelId, finalPrompt, SYSTEM_INSTRUCTION, handleChunk);
        break;
    }

    // Parse the final response
    const project = parseXmlResponse(fullText);

    // Add preview step
    if (project.previewCode) {
      steps.push({
        id: 'preview',
        label: 'Generating live preview',
        status: 'completed'
      });
    }

    // Mark session as completed
    if (sessionId) {
      await updateSessionProgress(supabase, sessionId, 'completed', steps);
    }

    return new Response(
      JSON.stringify({ ...project, tokenCount: totalTokens }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );

  } catch (error: unknown) {
    console.error("Error:", error);
    const errorMessage = error instanceof Error ? error.message : "Unknown error";

    // Check for common API errors
    if (errorMessage.includes('401') || errorMessage.includes('invalid_api_key') || errorMessage.includes('Unauthorized')) {
      return new Response(
        JSON.stringify({ error: "Invalid API key. Please check your API key in Settings → API Keys.", code: 'INVALID_API_KEY' }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (errorMessage.includes('429') || errorMessage.includes('rate_limit') || errorMessage.includes('quota')) {
      return new Response(
        JSON.stringify({ error: "API rate limit exceeded. Please try again later or check your API usage.", code: 'RATE_LIMIT' }),
        { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    return new Response(
      JSON.stringify({ error: errorMessage }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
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

function parseSeoSuggestionsResponse(text: string) {
  const fallback = {
    title: '',
    keywords: '',
    description: '',
  };

  const normalize = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
  const normalizeKeywords = (value: unknown) => {
    if (Array.isArray(value)) {
      const arr = value
        .map((item) => (typeof item === 'string' ? item.trim() : ''))
        .filter(Boolean);
      return Array.from(new Set(arr)).join(', ');
    }
    if (typeof value === 'string') {
      const arr = value
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);
      return Array.from(new Set(arr)).join(', ');
    }
    return '';
  };

  const parseCandidate = (candidate: unknown) => {
    if (!candidate || typeof candidate !== 'object') return null;
    const row = candidate as Record<string, unknown>;
    const title = normalize(row.title);
    const keywords = normalizeKeywords(row.keywords);
    const description = normalize(row.description);
    if (!title && !keywords && !description) return null;
    return {
      title,
      keywords,
      description,
    };
  };

  try {
    const direct = parseCandidate(JSON.parse(text));
    if (direct) return direct;
  } catch {
    // fallback parse below
  }

  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (jsonMatch) {
    try {
      const parsed = parseCandidate(JSON.parse(jsonMatch[0]));
      if (parsed) return parsed;
    } catch {
      // keep fallback
    }
  }

  return fallback;
}
