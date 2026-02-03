import type { Metadata } from "next";
import Script from "next/script";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { siteConfig } from "@/lib/site-config";
import { MainShell } from "@/components/main-shell";
import { LayoutWrapper } from "@/components/layout-wrapper";
import { fontVariables } from "@/lib/fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: siteConfig.name,
    template: `%s | ${siteConfig.name}`,
  },
  description: siteConfig.description,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const themeScript = `
(() => {
  try {
    const stored = localStorage.getItem("theme");
    const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    const theme = stored === "light" || stored === "dark" ? stored : (prefersDark ? "dark" : "light");
    document.documentElement.classList.toggle("dark", theme === "dark");
    document.documentElement.style.colorScheme = theme;

    const allowed = new Set([
      "theme-default",
      "theme-blue",
      "theme-green",
      "theme-amber",
      "theme-rose",
      "theme-purple",
      "theme-orange",
      "theme-teal",
    ]);
    const storedUiTheme = localStorage.getItem("uiTheme");
    const uiTheme = storedUiTheme && allowed.has(storedUiTheme) ? storedUiTheme : "theme-default";

    for (const t of allowed) document.documentElement.classList.remove(t);
    document.documentElement.classList.add(uiTheme);
  } catch (_) {}
})();
`;

  return (
    <html lang="en" className="theme-default" suppressHydrationWarning>
      <body
        className={`theme-container bg-background text-foreground font-sans antialiased ${fontVariables}`}
      >
        <Script
          id="theme-init"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{ __html: themeScript }}
        />
        <LayoutWrapper>
          <SiteHeader />
          <MainShell>{children}</MainShell>
          <SiteFooter />
        </LayoutWrapper>
      </body>
    </html>
  );
}
