"use client";

import { Printer } from "lucide-react";

/** Screen-only bar on print pages; hidden in print and in the PDF render (`bare`). Labels come from the document locale. */
export function PrintToolbar({ label, hint }: { label: string; hint: string }) {
  return (
    <div className="pr-toolbar">
      <span>{hint}</span>
      <button type="button" onClick={() => window.print()}>
        <Printer aria-hidden size={16} style={{ verticalAlign: "-3px", marginRight: 8 }} />
        {label}
      </button>
    </div>
  );
}
