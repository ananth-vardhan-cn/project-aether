export type CaptureRequestPayload = {
  inlineHtml?: unknown;
  title?: unknown;
};

export type CaptureWorkerRequestBody = {
  jobId?: unknown;
  userId?: unknown;
  projectId?: unknown;
  pageSlug?: unknown;
  sourceSignature?: unknown;
  requestOrigin?: unknown;
  authorizationHeader?: unknown;
  requestPayload?: CaptureRequestPayload | null;
};

export type CaptureResult = {
  storagePath: string;
  publicUrl: string | null;
};
