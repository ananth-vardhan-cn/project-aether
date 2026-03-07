import crypto from "node:crypto";
import type express from "express";

function asString(value: unknown) {
  return typeof value === "string" ? value : value == null ? "" : String(value);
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

export function getWorkerToken(req: express.Request) {
  const auth = asString(req.header("authorization")).trim();
  const bearer = auth.replace(/^Bearer\s+/i, "").trim();
  if (bearer) return bearer;
  return asString(req.header("x-aether-job-token")).trim();
}

export function getExpectedWorkerToken() {
  return asString(
    process.env.AETHER_COVER_CAPTURE_WORKER_TOKEN || process.env.AETHER_WORKER_TOKEN,
  ).trim();
}

export function verifyWorkerToken(provided: string) {
  const expected = getExpectedWorkerToken();
  if (!expected) {
    throw new Error("Worker misconfigured: missing AETHER_COVER_CAPTURE_WORKER_TOKEN or AETHER_WORKER_TOKEN.");
  }
  return Boolean(provided) && timingSafeEqualString(provided, expected);
}

export function getInternalPreviewToken() {
  return asString(
    process.env.AETHER_PREVIEW_CAPTURE_TOKEN
    || process.env.AETHER_INTERNAL_JOB_TOKEN
    || process.env.AETHER_WORKER_TOKEN,
  ).trim();
}
