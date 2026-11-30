import type { Metadata } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";
import { ThemeScript } from "@/components/theme";
import "./globals.css";

const instrument = localFont({
  src: [
    { path: "./fonts/InstrumentSans-Regular.ttf", weight: "400" },
    { path: "./fonts/InstrumentSans-Bold.ttf", weight: "700" },
  ],
  variable: "--font-instrument",
  display: "swap",
});
const jetbrains = localFont({
  src: [
    { path: "./fonts/JetBrainsMono-Regular.ttf", weight: "400" },
    { path: "./fonts/JetBrainsMono-Bold.ttf", weight: "700" },
  ],
  variable: "--font-jetbrains",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "Atlas by BeyondStack", template: "%s · Atlas" },
  description:
    "AI-powered cloud architecture engineering platform that transforms requirements into visual, validated cloud architectures and Infrastructure as Code.",
  icons: {
    icon: [
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/favicon-32x32.png", sizes: "32x32" },
    ],
    apple: "/apple-touch-icon.png",
  },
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
