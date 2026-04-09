import { describe, expect, it } from "vitest";

import {
  buildProjectSitePath,
  buildProjectSiteUrlFromBase,
  normalizeProjectSiteAccessMode,
  normalizeProjectSiteSlug,
} from "@/lib/project-sites";

describe("project site helpers", () => {
  it("normalizes slugs and access modes with plan gating", () => {
    expect(normalizeProjectSiteSlug("  My Amazing Site  ")).toBe("my-amazing-site");
    expect(normalizeProjectSiteAccessMode("public", false)).toBe("public");
    expect(normalizeProjectSiteAccessMode("unlisted", false)).toBe("public");
    expect(normalizeProjectSiteAccessMode("private", false)).toBe("public");
    expect(normalizeProjectSiteAccessMode("unlisted", true)).toBe("unlisted");
    expect(normalizeProjectSiteAccessMode("private", true)).toBe("private");
  });

  it("builds public and private site URLs", () => {
    expect(buildProjectSitePath({ slug: "demo-site" })).toBe("/sites/demo-site");
    expect(buildProjectSitePath({
      slug: "private-site",
      privateAccessToken: "secret123",
    })).toBe("/sites/private-site?key=secret123");
    expect(buildProjectSiteUrlFromBase("https://foryn.app/", {
      slug: "demo-site",
      pathSegments: ["blog", "launch"],
    })).toBe("https://foryn.app/sites/demo-site/blog/launch");
  });
});
