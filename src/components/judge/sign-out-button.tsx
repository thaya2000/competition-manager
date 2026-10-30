"use client";

import { useTransition } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { signOutJudge } from "@/server/actions/judge";

export function JudgeSignOutButton() {
  const t = useTranslations("judge");
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      aria-label={t("signOut")}
      title={t("signOut")}
      disabled={pending}
      onClick={() => start(async () => { await signOutJudge(); router.replace("/judge"); router.refresh(); })}
      className="press inline-flex size-11 items-center justify-center rounded-full text-muted disabled:opacity-50 [@media(hover:hover)]:hover:bg-primary-soft"
    >
      <LogOut className="size-5" aria-hidden />
    </button>
  );
}
