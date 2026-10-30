"use client";

import { toast } from "sonner";

export const UNDO_MS = 6000;

/**
 * USAGE: undoToast({ message: t("removed"), undoLabel: t("undo"), onUndo: async () => { await restoreAction(id); } });
 * Shows a sonner toast for 6 s with an Undo action. Pass already-translated strings (this is a plain helper, not a hook).
 * Returns the toast id so callers can dismiss it with toast.dismiss(id). Failures in onUndo show errorMessage if provided.
 */
export function undoToast({
  message, undoLabel, onUndo, errorMessage, duration = UNDO_MS,
}: {
  message: string;
  undoLabel: string;
  onUndo: () => void | Promise<void>;
  errorMessage?: string;
  duration?: number;
}) {
  return toast(message, {
    duration,
    action: {
      label: undoLabel,
      onClick: async () => {
        try {
          await onUndo();
        } catch {
          if (errorMessage) toast.error(errorMessage);
        }
      },
    },
  });
}
