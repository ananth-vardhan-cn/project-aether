export type ParsedProject = {
  files: Array<{ name: string; content: string; type: string }>;
  previewCode: string;
  buildPlan: string;
  buildSummary: string;
};

export class GenerationParseError extends Error {
  code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "GenerationParseError";
    this.code = code;
  }
}

function getFileType(name: string) {
  const normalized = name.toLowerCase();
  if (normalized.endsWith(".html") || normalized.endsWith(".htm")) return "html";
  if (normalized.endsWith(".css")) return "css";
  if (normalized.endsWith(".ts") || normalized.endsWith(".tsx")) return "typescript";
  if (normalized.endsWith(".json")) return "json";
  return "javascript";
}

export function parseXmlResponse(text: string): ParsedProject {
  const project: ParsedProject = {
    files: [],
    previewCode: "",
    buildPlan: "",
    buildSummary: "",
  };

  const buildPlanMatch = text.match(/<build_plan>([\s\S]*?)<\/build_plan>/);
  if (buildPlanMatch) project.buildPlan = buildPlanMatch[1].trim();

  const buildSummaryMatch = text.match(/<build_summary>([\s\S]*?)<\/build_summary>/);
  if (buildSummaryMatch) project.buildSummary = buildSummaryMatch[1].trim();

  const previewMatch = text.match(/<preview_html>([\s\S]*?)<\/preview_html>/);
  if (previewMatch) project.previewCode = previewMatch[1].trim();

  const fileRegex = /<file name="(.*?)">([\s\S]*?)<\/file>/g;
  let match: RegExpExecArray | null;
  while ((match = fileRegex.exec(text)) !== null) {
    const name = match[1].trim();
    if (!name) continue;
    const content = match[2].trim();
    const type = getFileType(name);
    project.files.push({ name, content, type });
  }

  if (!project.previewCode && project.files.length > 0) {
    const indexHtml = project.files.find((f) => f.name.toLowerCase() === "index.html");
    const fallbackHtml = project.files.find((f) => f.type === "html");
    if (indexHtml || fallbackHtml) project.previewCode = (indexHtml || fallbackHtml)?.content || "";
  }

  return project;
}

export function validateParsedProject(project: ParsedProject, rawText: string): void {
  if (!rawText.includes("</project>")) {
    throw new GenerationParseError(
      "INCOMPLETE_GENERATION",
      "Generation ended before closing the project. Please retry."
    );
  }

  const openFileTags = rawText.match(/<file\s+name="[^"]*">/g)?.length ?? 0;
  const closeFileTags = rawText.match(/<\/file>/g)?.length ?? 0;
  if (openFileTags !== closeFileTags) {
    throw new GenerationParseError(
      "INCOMPLETE_GENERATION",
      "Generation ended before all files were fully written. Please retry."
    );
  }

  const indexHtml = project.files.find((f) => f.name.toLowerCase() === "index.html");
  const fallbackHtml = project.files.find((f) => f.type === "html");
  const htmlFile = indexHtml || fallbackHtml;

  if (!project.previewCode && htmlFile?.content.trim()) {
    project.previewCode = htmlFile.content;
  }

  if (!htmlFile && project.previewCode.trim()) {
    project.files.unshift({ name: "index.html", content: project.previewCode, type: "html" });
    return;
  }

  if (!htmlFile && !project.previewCode.trim()) {
    throw new GenerationParseError(
      "GENERATION_NO_HTML_OUTPUT",
      "Generation completed without a usable HTML page. Please retry."
    );
  }
}

