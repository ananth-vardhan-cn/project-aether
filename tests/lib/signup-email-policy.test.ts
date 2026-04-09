import { describe, expect, it } from "vitest";

import {
  DISPOSABLE_EMAIL_SIGNUP_ERROR,
  getDisposableEmailSignupError,
  getEmailDomain,
  isDisposableEmailDomain,
  normalizeEmailAddress,
} from "@/lib/signup-email-policy";

describe("signup email policy", () => {
  it("normalizes emails and extracts domains", () => {
    expect(normalizeEmailAddress("  USER@Example.COM ")).toBe("user@example.com");
    expect(getEmailDomain("USER@Example.COM")).toBe("example.com");
  });

  it("detects exact disposable domains", () => {
    expect(isDisposableEmailDomain("person@mailinator.com")).toBe(true);
    expect(getDisposableEmailSignupError("person@mailinator.com")).toBe(
      DISPOSABLE_EMAIL_SIGNUP_ERROR
    );
  });

  it("detects wildcard disposable domains", () => {
    expect(isDisposableEmailDomain("person@inbox.anonaddy.com")).toBe(true);
  });

  it("allows normal email providers", () => {
    expect(isDisposableEmailDomain("person@gmail.com")).toBe(false);
    expect(getDisposableEmailSignupError("person@gmail.com")).toBeNull();
  });
});
