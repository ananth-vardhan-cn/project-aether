export type AIProvider = "gemini";

export type CredentialMode = "auto" | "hosted" | "byok";

export type ChatAttachment = {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  url: string;
  kind: "image" | "file";
};

export type GenerateAppRequest = {
  prompt: string;
  currentFiles?: Array<{ name: string; content: string; type: string }>;
  sessionId?: string;
  provider: AIProvider;
  modelId: string;
  dryRun?: boolean;
  bypassCache?: boolean;
  attachments?: ChatAttachment[];
  taskType?: "app_generation" | "seo_suggestions";
  credentialMode?: CredentialMode;
  quotaConsumed?: boolean;
};

export type GenerateAppWorkerBody = {
  jobId: string;
  userId: string;
  request: GenerateAppRequest;
};

export type GenerateAppResponse = {
  files?: Array<{ name: string; content: string; type: string }>;
  previewCode?: string;
  buildPlan?: string;
  buildSummary?: string;
  tokenCount?: number;
  cacheHit?: boolean;
  deduped?: boolean;
  error?: string;
  status?: number;
};
