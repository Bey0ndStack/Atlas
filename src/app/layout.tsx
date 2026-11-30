import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";
import { ThemeScript } from "@/components/theme";
import "./globals.css";

const instrument = localFont({
  src: [
    { path: "./fonts/InstrumentSans-400.woff2", weight: "400" },
    { path: "./fonts/InstrumentSans-500.woff2", weight: "500" },
    { path: "./fonts/InstrumentSans-600.woff2", weight: "600" },
  ],
  variable: "--font-instrument",
  display: "swap",
});
const jetbrains = localFont({
  src: [
    { path: "./fonts/JetBrainsMono-400.woff2", weight: "400" },
    { path: "./fonts/JetBrainsMono-500.woff2", weight: "500" },
  ],
  variable: "--font-jetbrains",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.APP_URL ?? "http://localhost:3000"),
  title: { default: "Atlas by BeyondStack", template: "%s · Atlas" },
  description:
    "AI-powered cloud architecture engineering platform that transforms requirements into visual, validated cloud architectures and Infrastructure as Code.",
  // Per docs/brand/LOGO_KIT_USAGE.html (Atlas Pipeline logo kit).
  icons: {
    icon: [
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/favicon-16.png", sizes: "16x16", type: "image/png" },
    ],
    apple: "/apple-touch-icon.png",
  },
  openGraph: {
    title: "Atlas by BeyondStack",
    description: "Design smarter. Build confidently.",
    images: [{ url: "/atlas-og-image.png", width: 1200, height: 630, alt: "Atlas by BeyondStack" }],
  },
  twitter: { card: "summary_large_image", images: ["/atlas-og-image.png"] },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#050505" },
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`dark ${instrument.variable} ${jetbrains.variable}`} suppressHydrationWarning>
      <head>
        <ThemeScript />
      </head>
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
