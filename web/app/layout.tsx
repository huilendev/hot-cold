import type { Metadata, Viewport } from "next";
import type { CSSProperties } from "react";
import { palette } from "@/lib/palette";
import localFont from "next/font/local";
import "@fontsource-variable/inter-tight";
import "@fontsource/space-mono/400.css";
import "@fontsource/space-mono/700.css";
import "./globals.css";
import "./play.css";

const hardtack = localFont({
  src: "./fonts/hardtack.woff",
  weight: "400",
  display: "swap",
  variable: "--font-heading",
  adjustFontFallback: false,
});

export const metadata: Metadata = {
  title: "Hot / Cold · Mistral",
  description: "One photo is hidden among thousands. Describe it until you find it. Built with Clipstral and Mistral Large 4.",
};

export const viewport: Viewport = { themeColor: palette["--color-stone-50"], colorScheme: "light" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={hardtack.variable} style={palette as CSSProperties}>
      <body>{children}</body>
    </html>
  );
}
