import type { Metadata } from "next";
import { cookies } from "next/headers";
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

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const cookieStore = await cookies();
  const cookieTheme = cookieStore.get("theme")?.value;
  const cookieUiTheme = cookieStore.get("uiTheme")?.value;
  const initialTheme = cookieTheme === "light" || cookieTheme === "dark" ? cookieTheme : null;
  const allowedUiThemes = new Set([
    "theme-default",
    "theme-blue",
    "theme-green",
    "theme-amber",
    "theme-rose",
    "theme-purple",
    "theme-orange",
    "theme-teal",
  ]);
  const initialUiTheme =
    cookieUiTheme && allowedUiThemes.has(cookieUiTheme) ? cookieUiTheme : "theme-default";
  const htmlClassName = `${initialUiTheme}${initialTheme === "dark" ? " dark" : ""}`;

  const themeScript = `
(() => {
  try {
    const stored = localStorage.getItem("theme");
    const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    const theme = stored === "light" || stored === "dark" ? stored : (prefersDark ? "dark" : "light");
    document.documentElement.classList.toggle("dark", theme === "dark");
    document.documentElement.style.colorScheme = theme;
    document.cookie = "theme=" + theme + "; path=/; max-age=31536000; samesite=lax";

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
    document.cookie = "uiTheme=" + uiTheme + "; path=/; max-age=31536000; samesite=lax";
  } catch (_) {}
})();
`;

  return (
    <html
      lang="en"
      className={htmlClassName}
      style={initialTheme ? ({ colorScheme: initialTheme } as React.CSSProperties) : undefined}
      suppressHydrationWarning
    >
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
