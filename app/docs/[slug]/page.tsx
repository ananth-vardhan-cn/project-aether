type DocsPageProps = {
  params: Promise<{ slug: string }>;
};

const docTitles: Record<string, string> = {
  "install-nextjs": "Install Next.js",
  "install-tailwindcss": "Install Tailwind CSS",
  "add-utilities": "Add utilities",
};

export default async function DocsPage({ params }: DocsPageProps) {
  const { slug } = await params;
  const title = docTitles[slug] ?? "Docs";

  return (
    <div className="space-y-4">
      <p className="text-sm font-medium text-muted-foreground">Documentation</p>
      <h1 className="text-3xl font-semibold text-foreground">{title}</h1>
      <p className="max-w-2xl text-sm text-muted-foreground">
        This placeholder is here so the sidebar links stay functional. Replace
        it with your real setup guide when ready.
      </p>
    </div>
  );
}
