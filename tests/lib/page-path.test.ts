import { describe, expect, it } from "vitest";

import {
  fileNameToPageSlug,
  inferProjectFileType,
  isHtmlPath,
  normalizePageSlug,
  normalizeProjectFilePath,
  pageSlugToFileName,
} from "@/lib/page-path";

describe("page-path utilities", () => {
  it("normalizes project file paths", () => {
    expect(normalizeProjectFilePath("  ./index.html ")).toBe("index.html");
    expect(normalizeProjectFilePath("\\pages\\\\about.html")).toBe("pages/about.html");
    expect(normalizeProjectFilePath("///foo//bar.css")).toBe("foo/bar.css");
  });

  it("infers project file type from extension", () => {
    expect(inferProjectFileType("index.html")).toBe("html");
    expect(inferProjectFileType("styles/site.css")).toBe("css");
    expect(inferProjectFileType("data.json")).toBe("json");
    expect(inferProjectFileType("main.tsx")).toBe("typescript");
    expect(inferProjectFileType("script.js")).toBe("javascript");
    expect(inferProjectFileType("unknown.bin")).toBe("typescript");
  });

  it("checks html path correctly", () => {
    expect(isHtmlPath("index.html")).toBe(true);
    expect(isHtmlPath("./pages/about.htm")).toBe(true);
    expect(isHtmlPath("app.tsx")).toBe(false);
  });

  it("normalizes page slug and round-trips file name conversions", () => {
    expect(normalizePageSlug("  About Us  ")).toBe("about-us");
    expect(normalizePageSlug("////")).toBe("home");
    expect(normalizePageSlug("Blog/2026:Q1")).toBe("blog/2026:q1");

    expect(pageSlugToFileName("home")).toBe("index.html");
    expect(pageSlugToFileName("about-us")).toBe("about-us.html");

    expect(fileNameToPageSlug("index.html")).toBe("home");
    expect(fileNameToPageSlug("pages/about-us.html")).toBe("pages/about-us");
    expect(fileNameToPageSlug("")).toBe("home");
  });
});
