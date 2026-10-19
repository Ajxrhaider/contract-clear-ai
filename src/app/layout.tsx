import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { AppProviders } from "@/components/providers";
import { LegalNoticeBar, SiteFooter, SiteHeader } from "@/components/site-header";
import "./globals.css";

const applicationName = "ContractClear AI by Hizaki Labs";

export const metadata: Metadata = {
  applicationName,
  title: {
    default: "ContractClear AI | Clarity before you sign",
    template: "%s | ContractClear AI",
  },
  description:
    "Understand contract terms, surface issues to discuss, and keep obligations in view. Informational assistance only; not formal legal advice.",
  manifest: "/site.webmanifest",
  icons: {
    icon: [
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/images/icon.svg", type: "image/svg+xml" },
    ],
    shortcut: "/favicon.svg",
    apple: [{ url: "/images/icon.svg", type: "image/svg+xml" }],
  },
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"),
};

export const viewport: Viewport = {
  themeColor: "#145c45",
  colorScheme: "light",
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en" data-scroll-behavior="smooth" suppressHydrationWarning>
      <body>
        <AppProviders>
          <a className="skip-link" href="#main-content">Skip to main content</a>
          <SiteHeader />
          <LegalNoticeBar />
          <main id="main-content">{children}</main>
          <SiteFooter />
        </AppProviders>
      </body>
    </html>
  );
}
