import crypto from "node:crypto";
import express from "express";

import { runCoverCapture, type CoverCaptureWorkerBody } from "./capture.js";

function jsonError(res: express.Response, status: number, message: string) {
  return res.status(status).json({ error: message });
}

function getWorkerToken(req: express.Request) {
  const auth = String(req.header("authorization") || "").trim();
  const bearer = auth.replace(/^Bearer\s+/i, "").trim();
  if (bearer) return bearer;
  return String(req.header("x-aether-job-token") || "").trim();
}

function timingSafeEqualString(left: string, right: string) {
  const leftBuf = Buffer.from(left, "utf8");
  const rightBuf = Buffer.from(right, "utf8");
  const len = Math.max(leftBuf.length, rightBuf.length, 1);
  const leftPadded = Buffer.alloc(len);
  const rightPadded = Buffer.alloc(len);
  leftBuf.copy(leftPadded);
  rightBuf.copy(rightPadded);
  const equal = crypto.timingSafeEqual(leftPadded, rightPadded);
  return equal && leftBuf.length === rightBuf.length;
}

const app = express();
app.use(express.json({ limit: "12mb" }));

app.get("/health", (_req, res) => {
  res.json({ ok: true });
});

app.post("/capture", async (req, res) => {
  const expected = String(
    process.env.AETHER_COVER_CAPTURE_WORKER_TOKEN
    || process.env.AETHER_WORKER_TOKEN
    || "",
  ).trim();
  if (!expected) {
    return jsonError(res, 500, "Worker misconfigured: missing cover capture worker token.");
  }

  const provided = getWorkerToken(req);
  if (!provided || !timingSafeEqualString(provided, expected)) {
    return jsonError(res, 401, "Unauthorized");
  }

  const body = (req.body || {}) as Partial<CoverCaptureWorkerBody>;
  const jobId = String(body.jobId || "").trim();
  const userId = String(body.userId || "").trim();
  const projectId = String(body.projectId || "").trim();
  const pageSlug = String(body.pageSlug || "home").trim() || "home";
  const sourceSignature = String(body.sourceSignature || "").trim();
  const requestOrigin = String(body.requestOrigin || "").trim();

  if (!jobId) return jsonError(res, 400, "jobId is required");
  if (!userId) return jsonError(res, 400, "userId is required");
  if (!projectId) return jsonError(res, 400, "projectId is required");
  if (!sourceSignature) return jsonError(res, 400, "sourceSignature is required");
  if (!requestOrigin) return jsonError(res, 400, "requestOrigin is required");

  try {
    const output = await runCoverCapture({
      jobId,
      userId,
      projectId,
      pageSlug,
      sourceSignature,
      requestPayload: body.requestPayload ?? null,
      requestOrigin,
      authorizationHeader: typeof body.authorizationHeader === "string" ? body.authorizationHeader : null,
    });
    return res.json(output);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return jsonError(res, 500, message || "Cover capture failed");
  }
});

const port = Number(process.env.PORT || "8080");
app.listen(port, () => {
  console.log(`aether-cover-capture-worker listening on :${port}`);
});
