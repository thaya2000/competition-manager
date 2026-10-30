/** Haptics only for meaningful moments (max reached, participant done, submit, error). No-op where unsupported. */
export function haptic(kind: "tick" | "success" | "error" = "tick") {
  try {
    if (typeof navigator === "undefined" || !("vibrate" in navigator)) return;
    navigator.vibrate(kind === "tick" ? 8 : kind === "success" ? [12, 40, 18] : [30, 40, 30]);
  } catch {
    /* ignore */
  }
}

export function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
