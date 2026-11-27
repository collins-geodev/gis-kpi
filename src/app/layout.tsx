import type { Metadata, Viewport } from "next";
import { JetBrains_Mono } from "next/font/google";
import { ConvexAuthNextjsServerProvider } from "@convex-dev/auth/nextjs/server";
import { ConvexClientProvider } from "./ConvexClientProvider";
import "./globals.css";

// PipWise type system: the system UI stack for text (see globals.css) and
// JetBrains Mono for data.
const jetbrains = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains" });

// The live-data backend. Connecting to it early (DNS + TLS while the page's
// JavaScript downloads) saves several round trips on every first load.
const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL;

export const metadata: Metadata = {
  title: {
    default: "GIS Team KPI Performance Dashboard",
    template: "%s · GIS KPI Dashboard",
  },
  description:
    "Auditable, role-based KPI performance management for the GIS Team — Technical Services.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F7F7F8" },
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <ConvexAuthNextjsServerProvider>
      <html
        lang="en"
        suppressHydrationWarning
        className={`dark ${jetbrains.variable}`}
        style={{ colorScheme: "dark" }}
      >
        <head>
          {convexUrl && <link rel="preconnect" href={convexUrl} crossOrigin="" />}
          {convexUrl && <link rel="dns-prefetch" href={convexUrl} />}
        </head>
        <body className="min-h-screen bg-background font-sans text-foreground antialiased">
          <ConvexClientProvider>{children}</ConvexClientProvider>
        </body>
      </html>
    </ConvexAuthNextjsServerProvider>
  );
}
