"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { saveJudgeDraft } from "@/server/actions/judge";
import type { SaveChange } from "./types";

export type SaveState = "idle" | "saving" | "saved" | "offline" | "error";
export type Fatal = "session" | "locked" | "forbidden";

const DEBOUNCE_MS = 600;
const BATCH = 200;

/**
 * Optimistic, debounced, offline-tolerant autosave. Callers update local state first, then queue();
 * the latest change per field wins. Failed sends keep their changes and retry with backoff, on
 * reconnect, and when the tab is shown again.
 */
export function useDraftSaver(roundId: string, enabled: boolean, onFatal: (e: Fatal) => void) {
  const pending = useRef(new Map<string, SaveChange>());
  const inflight = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const attempt = useRef(0);
  const fatal = useRef(onFatal);
  useEffect(() => {
    fatal.current = onFatal;
  });
  const flushRef = useRef<() => Promise<void>>(async () => {});
  const [state, setState] = useState<SaveState>("idle");
  const [unsaved, setUnsaved] = useState(0);

  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    if (inflight.current || pending.current.size === 0) return;
    inflight.current = true;
    const batch = [...pending.current.entries()].slice(0, BATCH);
    batch.forEach(([k]) => pending.current.delete(k));
    setState("saving");
    let failed = false;
    try {
      const res = await saveJudgeDraft({ roundId, changes: batch.map(([, c]) => c) });
      if (!res.ok) {
        if (res.error === "session" || res.error === "locked" || res.error === "forbidden") {
          fatal.current(res.error);
          pending.current.clear();
          setState("idle"); // the screen switches to its locked/session-ended state, a retry badge would mislead
        } else {
          setState("error"); // invalid: drop the batch, the server never accepts it
        }
      } else {
        attempt.current = 0;
        setState(pending.current.size ? "saving" : "saved");
      }
    } catch {
      failed = true;
      for (const [k, c] of batch) if (!pending.current.has(k)) pending.current.set(k, c);
      setState("offline");
    } finally {
      inflight.current = false;
      setUnsaved(pending.current.size);
    }
    if (pending.current.size > 0) {
      const delay = failed ? Math.min(15000, 1500 * 2 ** attempt.current++) : 0;
      timer.current = setTimeout(() => flushRef.current(), delay);
    }
  }, [roundId]);

  useEffect(() => {
    flushRef.current = flush;
  }, [flush]);

  const queue = useCallback(
    (key: string, change: SaveChange) => {
      if (!enabled) return;
      pending.current.set(key, change);
      setUnsaved(pending.current.size);
      clearTimeout(timer.current);
      timer.current = setTimeout(flush, DEBOUNCE_MS);
    },
    [enabled, flush],
  );

  const flushNow = useCallback(() => {
    attempt.current = 0;
    return flush();
  }, [flush]);

  /** Resolves true once everything queued has reached the server. */
  const drain = useCallback(async () => {
    for (let i = 0; i < 6; i++) {
      await flushNow();
      if (pending.current.size === 0 && !inflight.current) return true;
      await new Promise((r) => setTimeout(r, 400));
    }
    return false;
  }, [flushNow]);

  useEffect(() => {
    const online = () => flushNow();
    const visible = () => document.visibilityState === "hidden" ? flush() : flushNow();
    const leave = (e: BeforeUnloadEvent) => {
      if (pending.current.size > 0 || inflight.current) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("online", online);
    document.addEventListener("visibilitychange", visible);
    window.addEventListener("beforeunload", leave);
    return () => {
      window.removeEventListener("online", online);
      document.removeEventListener("visibilitychange", visible);
      window.removeEventListener("beforeunload", leave);
      clearTimeout(timer.current);
    };
  }, [flush, flushNow]);

  return { queue, state, unsaved, flushNow, drain };
}
