"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { ChevronLeft, ChevronRight, Maximize2, Pause, Play, Trophy, LogOut } from "lucide-react";
import { MedalBadge } from "@/components/status-badge";
import { cn } from "@/lib/utils";
import { formatClock, useL } from "./hooks";
import type { BoardSnapshot } from "@/server/queries/dashboard";
import "./board.css";

export const ROTATE_MS = 12_000;
const POLL_MS = 15_000;

/** The board is always dark: a venue TV in a bright hall reads best, and gold glows on it. */
const BOARD_VARS = {
  "--background": "#0e1020",
  "--card": "#161a2e",
  "--foreground": "#eceef8",
  "--muted-foreground": "#a3a8c3",
  "--border": "#272c47",
  "--primary": "#818cf8",
  "--primary-soft": "#23264a",
  "--accent": "#e3b45c",
  "--accent-soft": "#3a2f1a",
  "--glass": "rgb(22 26 46 / 0.72)",
  colorScheme: "dark",
  background:
    "radial-gradient(70rem 36rem at 50% -12%, rgb(227 180 92 / 0.16), transparent 70%), radial-gradient(50rem 30rem at 100% 110%, rgb(129 140 248 / 0.12), transparent 70%), #0e1020",
} as React.CSSProperties;

async function fetchBoard(): Promise<BoardSnapshot> {
  const res = await fetch("/api/board", { cache: "no-store" });
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="press inline-flex size-11 items-center justify-center rounded-full border border-border bg-card/60 text-foreground [@media(hover:hover)]:hover:bg-primary-soft [&_svg]:size-5"
    >
      {children}
    </button>
  );
}

export function BoardView({ initial, isStaff, lang }: { initial: BoardSnapshot; isStaff: boolean; lang: "en" | "ta" }) {
  const t = useTranslations("dashboard.board");
  const locale = useLocale();
  const l = useL();
  const { data, isError, dataUpdatedAt } = useQuery({
    queryKey: ["board"],
    queryFn: fetchBoard,
    initialData: initial,
    initialDataUpdatedAt: Date.parse(initial.generatedAt),
    refetchInterval: POLL_MS,
    staleTime: POLL_MS / 2,
  });

  const cards = data.competitions;
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const count = cards.length;
  const current = count ? index % count : 0;
  const card = cards[current];

  const go = useCallback((delta: number) => setIndex((i) => (count ? (((i % count) + delta + count) % count) : 0)), [count]);

  // Rotation restarts whenever the slide changes, so manual navigation always gets a full 12 s.
  useEffect(() => {
    if (paused || count < 2) return;
    const id = window.setTimeout(() => go(1), ROTATE_MS);
    return () => window.clearTimeout(id);
  }, [current, paused, count, go]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
      else if (e.key === " " && !(e.target instanceof HTMLButtonElement) && !(e.target instanceof HTMLAnchorElement)) {
        e.preventDefault();
        setPaused((p) => !p);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go]);

  const touchX = useRef<number | null>(null);
  const toggleFullscreen = () => {
    try {
      if (document.fullscreenElement) void document.exitFullscreen();
      else void document.documentElement.requestFullscreen?.();
    } catch {}
  };

  const { edition } = data;
  const editionName = l(edition.name);
  const gutter = "px-[clamp(1rem,3.5vw,4rem)]";

  return (
    <div
      lang={lang}
      style={BOARD_VARS}
      className={cn("fixed inset-0 flex flex-col overflow-hidden text-foreground", paused && "board-paused")}
      onTouchStart={(e) => { touchX.current = e.touches[0].clientX; }}
      onTouchEnd={(e) => {
        if (touchX.current === null) return;
        const dx = e.changedTouches[0].clientX - touchX.current;
        touchX.current = null;
        if (Math.abs(dx) > 60) go(dx < 0 ? 1 : -1);
      }}
    >
      <header className={cn("pt-safe flex flex-wrap items-center gap-x-4 gap-y-3 py-4", gutter)}>
        {edition.logoUrl && (
          // eslint-disable-next-line @next/next/no-img-element -- logo is an arbitrary uploaded URL
          <img src={edition.logoUrl} alt="" className="h-[clamp(2.5rem,5vw,4.5rem)] w-auto rounded-lg" />
        )}
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 text-[clamp(0.75rem,1.2vw,1.1rem)] font-semibold uppercase tracking-[0.18em] text-accent">
            <span className={cn("size-2 rounded-full", isError ? "bg-warning" : "bg-accent motion-safe:animate-pulse")} aria-hidden />
            {t("label")}
          </p>
          <h1 className="mt-0.5 text-[clamp(1.1rem,2.4vw,2rem)] font-semibold leading-tight">
            {editionName || edition.year}
            {edition.venue && <span className="font-normal text-muted"> · {t("forVenue", { venue: edition.venue })}</span>}
          </h1>
        </div>
        <nav aria-label={t("language")} className="flex items-center rounded-full border border-border bg-card/60 p-1 text-sm font-medium">
          {(["en", "ta"] as const).map((code) => (
            <Link
              key={code}
              href={`/board?lang=${code}`}
              replace
              lang={code}
              aria-current={lang === code ? "true" : undefined}
              className={cn("press inline-flex min-h-9 min-w-11 items-center justify-center rounded-full px-3 pointer-coarse:min-h-11", lang === code ? "bg-accent text-[#1a1408]" : "text-muted [@media(hover:hover)]:hover:text-foreground")}
            >
              {code === "en" ? "EN" : "தமிழ்"}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          {count > 1 && (
            <IconButton label={paused ? t("play") : t("pause")} onClick={() => setPaused((p) => !p)}>
              {paused ? <Play /> : <Pause />}
            </IconButton>
          )}
          <IconButton label={t("fullscreen")} onClick={toggleFullscreen}><Maximize2 /></IconButton>
          {isStaff && (
            <Link href="/dashboard" aria-label={t("exit")} title={t("exit")} className="press inline-flex size-11 items-center justify-center rounded-full border border-border bg-card/60 [@media(hover:hover)]:hover:bg-primary-soft [&_svg]:size-5">
              <LogOut />
            </Link>
          )}
        </div>
      </header>

      <main className={cn("board-scroll flex min-h-0 flex-1 flex-col overflow-y-auto py-4", gutter)}>
        {!card ? (
          <div className="m-auto flex max-w-xl flex-col items-center text-center">
            <div className="flex size-[clamp(4.5rem,9vw,7rem)] items-center justify-center rounded-full bg-accent-soft text-accent shadow-[0_0_60px_-10px_rgb(227_180_92/0.5)] [&_svg]:size-1/2">
              <Trophy aria-hidden />
            </div>
            <h2 className="mt-6 font-serif text-[clamp(1.75rem,4vw,3rem)] font-semibold">{t("emptyTitle")}</h2>
            <p className="mt-2 text-[clamp(1rem,1.6vw,1.35rem)] text-muted">{t("emptyDesc")}</p>
          </div>
        ) : (
          <section key={card.roundId} aria-live="polite" className="m-auto w-full max-w-6xl py-2">
            <p className="board-rise text-[clamp(0.85rem,1.6vw,1.4rem)] font-semibold uppercase tracking-[0.2em] text-accent">{l(card.category)}</p>
            <h2 className="board-rise mt-1 font-serif text-[clamp(2rem,5.6vw,5rem)] font-semibold leading-[1.05]" style={{ animationDelay: "60ms" }}>
              {l(card.competition)}
            </h2>
            <ol className="mt-[clamp(1rem,3vh,2.5rem)] space-y-[clamp(0.5rem,1.4vh,1rem)]">
              {card.places.map((p, i) => (
                <li
                  key={`${p.place}-${i}`}
                  style={{ animationDelay: `${180 + i * 140}ms` }}
                  className={cn(
                    "flex items-center gap-[clamp(0.75rem,2vw,1.75rem)] rounded-[clamp(0.75rem,1.4vw,1.5rem)] border px-[clamp(0.75rem,2vw,2rem)] py-[clamp(0.6rem,1.6vh,1.25rem)]",
                    p.place === 1 ? "board-winner border-accent/50 bg-accent-soft" : "board-rise glass border-border",
                  )}
                >
                  <MedalBadge place={p.place} className="size-[clamp(2.5rem,5vw,4.75rem)] shrink-0 text-[clamp(1.1rem,2.6vw,2.4rem)]" />
                  <div className="min-w-0 flex-1">
                    <p className="text-[clamp(1.2rem,3.3vw,3rem)] font-semibold leading-tight">{l(p.name)}</p>
                    <p className="text-[clamp(0.9rem,1.8vw,1.6rem)] text-muted">{p.school}</p>
                  </div>
                  {p.place === 1 && <Trophy className="size-[clamp(1.5rem,3.5vw,3.25rem)] shrink-0 text-accent" aria-label={t("firstPlace")} />}
                </li>
              ))}
            </ol>
          </section>
        )}
      </main>

      <footer className={cn("pb-safe pt-2", gutter)}>
        <div className="flex items-center justify-between gap-4">
          {count > 1 ? (
            <div className="flex items-center gap-1">
              <IconButton label={t("previous")} onClick={() => go(-1)}><ChevronLeft /></IconButton>
              <ul className="flex max-w-[40vw] items-center overflow-x-auto px-1" aria-label={t("position", { current: current + 1, total: count })}>
                {cards.map((c, i) => (
                  <li key={c.roundId}>
                    <button
                      type="button"
                      onClick={() => setIndex(i)}
                      aria-label={t("goTo", { name: l(c.competition) })}
                      aria-current={i === current ? "true" : undefined}
                      className="group flex size-6 items-center justify-center"
                    >
                      <span className={cn("block rounded-full transition-all duration-300", i === current ? "h-2 w-6 bg-accent" : "size-2 bg-border [@media(hover:hover)]:group-hover:bg-muted")} />
                    </button>
                  </li>
                ))}
              </ul>
              <IconButton label={t("next")} onClick={() => go(1)}><ChevronRight /></IconButton>
            </div>
          ) : (
            <span />
          )}
          <p className="nums text-[clamp(0.75rem,1.1vw,1rem)] text-muted">
            {count > 0 && <span className="mr-3">{t("position", { current: current + 1, total: count })}</span>}
            {t("updated", { time: formatClock(dataUpdatedAt || data.generatedAt, locale, data.tz) })}
          </p>
        </div>
        {count > 1 && !paused && (
          <div className="mt-2 h-0.5 overflow-hidden rounded-full bg-border/60 motion-reduce:hidden" aria-hidden>
            <div key={card?.roundId} className="board-progress h-full bg-accent" style={{ "--board-ms": `${ROTATE_MS}ms` } as React.CSSProperties} />
          </div>
        )}
      </footer>
    </div>
  );
}
