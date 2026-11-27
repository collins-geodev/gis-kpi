"use client";

import { ReactNode } from "react";
import { ConvexReactClient } from "convex/react";
import { ConvexAuthNextjsProvider } from "@convex-dev/auth/nextjs";
import { ConvexQueryCacheProvider } from "convex-helpers/react/cache/provider";
import { ThemeProvider } from "next-themes";

const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL;

// Fail loudly in dev if the URL is missing (set by `npx convex dev`).
if (!convexUrl) {
  // eslint-disable-next-line no-console
  console.warn(
    "NEXT_PUBLIC_CONVEX_URL is not set. Run `npx convex dev` and copy the URL into .env.local.",
  );
}

const convex = new ConvexReactClient(convexUrl ?? "https://placeholder.convex.cloud");

export function ConvexClientProvider({ children }: { children: ReactNode }) {
  return (
    <ConvexAuthNextjsProvider client={convex}>
      {/* Dark is the default for everyone. The OS setting is not followed, and the
          new storage key resets choices saved under the previous theme. */}
      <ThemeProvider
        attribute="class"
        defaultTheme="dark"
        enableSystem={false}
        storageKey="gis-kpi-theme"
        disableTransitionOnChange
      >
        {/* Keeps each page's live query open for 10 minutes after you leave it,
            so going back to a page shows its data at once instead of
            re-fetching it from the US. */}
        <ConvexQueryCacheProvider expiration={10 * 60_000} maxIdleEntries={60}>
          {children}
        </ConvexQueryCacheProvider>
      </ThemeProvider>
    </ConvexAuthNextjsProvider>
  );
}
