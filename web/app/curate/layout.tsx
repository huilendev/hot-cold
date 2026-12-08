import type { Metadata } from "next";

export const metadata: Metadata = { title: "Pick the photos · Hot / Cold", robots: { index: false, follow: false } };

export default function CurateLayout({ children }: { children: React.ReactNode }) {
  return children;
}
