export function parseXmlResponse(text: string) {
  const project = {
    files: [] as Array<{ name: string; content: string; type: string }>,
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
    const name = match[1];
    const content = match[2].trim();
    let type = "javascript";
    if (name.endsWith(".html")) type = "html";
    else if (name.endsWith(".css")) type = "css";
    else if (name.endsWith(".ts") || name.endsWith(".tsx")) type = "typescript";
    else if (name.endsWith(".json")) type = "json";
    project.files.push({ name, content, type });
  }

  if (!project.previewCode && project.files.length > 0) {
    const indexHtml = project.files.find((f) => f.name === "index.html");
    if (indexHtml) project.previewCode = indexHtml.content;
  }

  return project;
}

