import { describe, expect, it } from "vitest";

import { POST } from "@/app/api/marketplace/[slug]/remix/route";

describe("POST /api/marketplace/[slug]/remix", () => {
  it("returns 400 when slug is missing", async () => {
    const request = new Request("http://localhost/api/marketplace//remix", {
      method: "POST",
    });

    const response = await POST(request, {
      params: Promise.resolve({ slug: "" }),
    });

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      error: "Template slug is required.",
    });
  });
});
