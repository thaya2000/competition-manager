import type { Metadata, Viewport } from "next";

export const metadata: Metadata = { title: "Judge", robots: { index: false } };

// Marking happens one-handed on a phone: no pinch-zoom surprises, keyboard resizes the layout.
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", interactiveWidget: "resizes-content" };

export default function JudgeLayout({ children }: { children: React.ReactNode }) {
  return <div className="min-h-dvh bg-background text-foreground">{children}</div>;
}
