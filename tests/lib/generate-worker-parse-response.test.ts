import { describe, expect, it } from "vitest";

import { parseXmlResponse, validateParsedProject } from "@/cloud-run/generate-worker/src/parse-response";

describe("generate worker XML parsing", () => {
  it("rejects output missing the closing project tag", () => {
    const parsed = parseXmlResponse(`
<project>
  <build_plan>Build a portfolio.</build_plan>
  <file name="index.html"><main>Hi</main></file>
`);

    expect(() => validateParsedProject(parsed, "<project><file name=\"index.html\">Hi</file>")).toThrow(
      "Generation ended before closing the project"
    );
  });

  it("rejects output with an unfinished file", () => {
    const raw = `
<project>
  <build_plan>Build a portfolio.</build_plan>
  <file name="index.html"><main>Hi</main>
</project>
`;
    const parsed = parseXmlResponse(raw);

    expect(() => validateParsedProject(parsed, raw)).toThrow(
      "Generation ended before all files were fully written"
    );
  });

  it("keeps preview-only HTML usable by adding index.html", () => {
    const raw = `
<project>
  <build_plan>Build a portfolio.</build_plan>
  <preview_html><main>Hi</main></preview_html>
  <build_summary>Done!</build_summary>
</project>
`;
    const parsed = parseXmlResponse(raw);

    validateParsedProject(parsed, raw);

    expect(parsed.previewCode).toBe("<main>Hi</main>");
    expect(parsed.files).toEqual([{ name: "index.html", content: "<main>Hi</main>", type: "html" }]);
  });
});
