import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

import { ProvidersShell } from "@/components/providers/providers-shell";
import { ThemeProvider } from "@/components/providers/theme-provider";
import { AppSplashScreen } from "@/components/app-splash-screen";
import { DAYPART_BOOT_SCRIPT } from "@/lib/daypart/daypart";
import { DaypartSync } from "@/hooks/use-daypart";

/* Redesign type system — see docs/redesign/README.md. Self-hosted (latin)
   rather than next/font/google so builds never depend on a Google Fonts fetch,
   which intermittently failed on Vercel. */
/* Nunito everywhere (30 Nov 2026): rounded and friendly, the closest free match to
   Duolingo's Feather + DIN Round. Display text uses the same font at 900, a touch
   smaller (size-adjust) since it replaces a tall, narrow headline face. */
const body = localFont({
  src: "./fonts/nunito.woff2",
  weight: "400 1000",
  variable: "--font-body",
  display: "swap",
});

const display = localFont({
  src: "./fonts/nunito.woff2",
  weight: "400 1000",
  variable: "--font-display",
  display: "swap",
  declarations: [{ prop: "size-adjust", value: "88%" }],
});

const mono = localFont({
  src: [
    { path: "./fonts/ibm-plex-mono-500.woff2", weight: "500" },
    { path: "./fonts/ibm-plex-mono-600.woff2", weight: "600" },
  ],
  variable: "--font-mono",
  display: "swap",
});

const brand = localFont({
  src: "./fonts/fredoka.woff2",
  weight: "600 700",
  variable: "--font-brand",
  display: "swap",
});

const appUrl = process.env.NEXT_PUBLIC_URL || "http://localhost:3000";

// Dark mode is temporarily forced off in production (see theme-provider.tsx)
// — pinned to light here too so native browser chrome (address bar tint,
// scrollbars) doesn't mismatch the always-light page content.
export const viewport = {
  themeColor: "#ffffff",
  colorScheme: "light",
} as const;

export const metadata: Metadata = {
  title: "Delulu — Build habits you can't skip",
  description:
    "Pick a habit, put your word or a little money on it, and prove it each day with a photo. Free to start.",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Delulu — Build habits you can't skip",
  },
  openGraph: {
    title: "Delulu — Build habits you can't skip",
    description:
      "Pick a habit, put your word or a little money on it, and prove it each day with a photo. Free to start.",
    url: appUrl,
    siteName: "delulu",
  },
  icons: {
    icon: [
      { url: "/favicon_io/favicon-32x32.png?v=2", sizes: "32x32", type: "image/png" },
      { url: "/favicon_io/favicon-16x16.png?v=2", sizes: "16x16", type: "image/png" },
    ],
    shortcut: ["/favicon_io/favicon.ico?v=2"],
    apple: ["/favicon_io/apple-touch-icon.png"],
  },
  other: {
    "talentapp:project_verification":
      "388013914dddfaf9eef917711abcf5a4e51ad8b8bb32543a6ea374464cf32bd8ed80df08cbac444af7058282ea33c0415a72bda68b0da574009e714f082e2781",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Chrome/Brave fire `beforeinstallprompt` once, often before React
            hydrates — stash it here so useInstallPrompt can pick it up. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `window.addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.__deluluInstallPrompt=e;});`,
          }}
        />
        {/* Time-of-day background, set before first paint (see lib/daypart). */}
        <script dangerouslySetInnerHTML={{ __html: DAYPART_BOOT_SCRIPT }} />
        <script
          dangerouslySetInnerHTML={{
            __html: `if(location.pathname.indexOf("/how-it-works")===0)document.documentElement.classList.add("delulu-clip");`,
          }}
        />
      </head>
      <body
        className={`${body.variable} ${display.variable} ${mono.variable} ${brand.variable} antialiased`}
      >
        <ThemeProvider>
          <AppSplashScreen />
          <DaypartSync />
          <ProvidersShell>{children}</ProvidersShell>
        </ThemeProvider>
      </body>
    </html>
  );
}
