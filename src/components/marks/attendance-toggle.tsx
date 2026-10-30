"use client";

import { UserCheck, UserX } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

export type AttendanceValue = "UNKNOWN" | "PRESENT" | "ABSENT";

/** Present / absent segmented toggle for one seat; pressing the active side clears it. */
export function AttendanceToggle({
  name, value, disabled, onChange,
}: { name: string; value: AttendanceValue; disabled: boolean; onChange: (next: AttendanceValue) => void }) {
  const t = useTranslations("marks");
  const absent = value === "ABSENT";
  return (
    <div role="group" aria-label={t("grid.attendanceFor", { name })} className="inline-flex overflow-hidden rounded-[8px] border border-border">
      <button
        type="button" disabled={disabled}
        aria-pressed={value === "PRESENT"} aria-label={t("grid.present")}
        onClick={() => onChange(value === "PRESENT" ? "UNKNOWN" : "PRESENT")}
        className={cn("press flex h-11 min-w-11 items-center justify-center gap-1 px-2.5 text-xs font-medium disabled:opacity-60",
          value === "PRESENT" ? "bg-success-soft text-success" : "bg-card text-muted [@media(hover:hover)]:hover:bg-primary-soft")}
      >
        <UserCheck className="size-4" aria-hidden /><span className="hidden lg:inline">{t("grid.present")}</span>
      </button>
      <button
        type="button" disabled={disabled}
        aria-pressed={absent} aria-label={t("grid.absent")}
        onClick={() => onChange(absent ? "UNKNOWN" : "ABSENT")}
        className={cn("press flex h-11 min-w-11 items-center justify-center gap-1 border-l border-border px-2.5 text-xs font-medium disabled:opacity-60",
          absent ? "bg-danger-soft text-danger" : "bg-card text-muted [@media(hover:hover)]:hover:bg-primary-soft")}
      >
        <UserX className="size-4" aria-hidden /><span className="hidden lg:inline">{t("grid.absent")}</span>
      </button>
    </div>
  );
}
