import { describe, expect, it } from "vitest";

import { GET } from "@/app/api/share/[shareId]/route";

describe("GET /api/share/[shareId]", () => {
  it("returns 500 when Supabase server env vars are missing", async () => {
    const previousUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const previousServiceRole = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const previousServiceKey = process.env.SUPABASE_SERVICE_KEY;

    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.SUPABASE_SERVICE_KEY;

    try {
      const request = new Request("http://localhost/api/share/demo-share");
      const response = await GET(request, {
        params: Promise.resolve({ shareId: "demo-share" }),
      });

      expect(response.status).toBe(500);
      await expect(response.json()).resolves.toEqual({
        error: "Public share API is not configured.",
      });
    } finally {
      if (previousUrl == null) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
      else process.env.NEXT_PUBLIC_SUPABASE_URL = previousUrl;

      if (previousServiceRole == null) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
      else process.env.SUPABASE_SERVICE_ROLE_KEY = previousServiceRole;

      if (previousServiceKey == null) delete process.env.SUPABASE_SERVICE_KEY;
      else process.env.SUPABASE_SERVICE_KEY = previousServiceKey;
    }
  });
});
