import type { Metadata, Viewport } from "next";
// Mistral's brand fallback pair, self-hosted: Inter Tight for text, Space Mono for numbers and buttons.
import "@fontsource-variable/inter-tight";
import "@fontsource/space-mono/400.css";
import "@fontsource/space-mono/700.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Hot / Cold · Mistral",
  description: "One photo is hidden among thousands. Describe it until you find it. Built with Clipstral, Mistral Large 4 and Voxtral.",
};

export const viewport: Viewport = { themeColor: "#171722" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
