export function sanitizePrompt(prompt: string) {
  const source = String(prompt || "").trim();
  if (!source) return { ok: false as const, error: "Prompt is required." };

  const MAX_PROMPT_LENGTH = 4000;
  const sanitized = source.replace(/\s+/g, " ");
  if (sanitized.length > MAX_PROMPT_LENGTH) {
    return { ok: false as const, error: `Prompt is too long. Maximum ${MAX_PROMPT_LENGTH} characters allowed.` };
  }

  const HARMFUL_PATTERNS = [
    /\bpassword\s*reset\b/i,
    /\bcredit\s*card\b/i,
    /\bfake\s*(login|bank|paypal|amazon)\b/i,
    /\bscam\s*(page|site|website)\b/i,
  ];
  for (const pattern of HARMFUL_PATTERNS) {
    if (pattern.test(sanitized)) {
      return { ok: false as const, error: "This type of application cannot be generated." };
    }
  }

  return { ok: true as const, prompt: sanitized };
}

