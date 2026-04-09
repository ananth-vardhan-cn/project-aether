import type { Metadata } from "next";
import { Suspense } from "react";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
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
  icons: {
    icon: "/foryn-icon.svg",
    shortcut: "/foryn-icon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className="dark"
      style={{ colorScheme: "dark" } as React.CSSProperties}
      suppressHydrationWarning
    >
      <body
        className={`bg-background text-foreground font-sans antialiased ${fontVariables}`}
      >
        <LayoutWrapper>
          <Suspense fallback={null}>
            <SiteHeader />
          </Suspense>
          <MainShell>{children}</MainShell>
          <SiteFooter />
        </LayoutWrapper>
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}
