import express from "express";
import crypto from "node:crypto";
import { runGeneration } from "./generate.js";
import type { GenerateAppWorkerBody } from "./types.js";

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

app.post("/generate", async (req, res) => {
  const expected = String(process.env.AETHER_WORKER_TOKEN || "").trim();
  if (!expected) return jsonError(res, 500, "Worker misconfigured: missing AETHER_WORKER_TOKEN.");

  const provided = getWorkerToken(req);
  if (!provided || !timingSafeEqualString(provided, expected)) return jsonError(res, 401, "Unauthorized");

  const body = req.body as Partial<GenerateAppWorkerBody>;
  const jobId = String(body.jobId || "").trim();
  const userId = String(body.userId || "").trim();
  const request = body.request as GenerateAppWorkerBody["request"] | undefined;
  if (!jobId) return jsonError(res, 400, "jobId is required");
  if (!userId) return jsonError(res, 400, "userId is required");
  if (!request || typeof request !== "object") return jsonError(res, 400, "request is required");

  try {
    const output = await runGeneration({ jobId, userId, request });
    if (output && typeof output === "object" && output.error) {
      const status = typeof output.status === "number" ? output.status : undefined;
      const httpStatus = status && status >= 400 && status <= 599 ? status : 500;
      return res.status(httpStatus).json(output);
    }
    return res.json(output);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return jsonError(res, 500, message || "Generation failed");
  }
});

const port = Number(process.env.PORT || "8080");
app.listen(port, () => {
  console.log(`aether-generate-worker listening on :${port}`);
});
