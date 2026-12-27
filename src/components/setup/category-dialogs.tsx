"use client";

import { Users } from "lucide-react";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/input";
import { ageMode, ageProblem, formatAge, parseAge, type AgeMode, type AgeRange } from "@/domain/age-range";
import { createCategory, updateCategory } from "@/lib/api/setup";
import { DEFAULT_MINUTES, TimeField } from "@/components/time-field";
import { cn } from "@/lib/utils";
import { InfoHint } from "@/components/ui/info-hint";
import { RoomPicker } from "@/components/room-picker";
import { useApi } from "@/components/setup/staff-page";
import { createCompetition, updateCompetition } from "@/lib/api/setup";
import { AgeField } from "./age-field";
import type { ActionResult } from "./schemas";
import { useRun } from "./use-run";

function useFieldError() {
  const errs = useTranslations("setup.errors");
  return (e?: string) => (e ? (errs.has(e) ? errs(e) : errs("invalid")) : undefined);
}

type Names = { code: string; name: string; nameTa: string };

export function CategoryDialog({
  open, onOpenChange, editionId, category, onSaved,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  editionId: string;
  category?: { id: string; code: string; name: string; nameTa: string | null; description: string | null };
  onSaved: (id: string) => void;
}) {
  const t = useTranslations("setup.categories");
  const common = useTranslations("common");
  const fe = useFieldError();
  const { run, pending, message } = useRun();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [v, setV] = useState({ code: category?.code ?? "", name: category?.name ?? "", nameTa: category?.nameTa ?? "", description: category?.description ?? "" });
  const [age, setAge] = useState<AgeRange>(() => parseAge(category?.description) ?? { from: null, to: null });
  const [mode, setMode] = useState<AgeMode>(() => ageMode(age));
  const [ageEdited, setAgeEdited] = useState(false);
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV((p) => ({ ...p, [k]: e.target.value }));

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={category ? t("editTitle") : t("addTitle")}
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>{common("cancel")}</Button>
          <Button
            type="submit"
            form="category-form"
            loading={pending}
          >
            {common("save")}
          </Button>
        </>
      }
    >
      <form
        id="category-form"
        className="space-y-4 pb-2"
        onSubmit={(e) => {
          e.preventDefault();
          setErrors({});
          if (ageProblem(mode, age)) return;
          // An older written note stays as it is until the ages are changed.
          const body = ageEdited ? { ...v, description: formatAge(age) } : v;
          run<{ id?: string }>(
            async (): Promise<ActionResult<{ id?: string }>> => {
              if (category) {
                const r = await updateCategory(category.id, body);
                return r.ok ? { ok: true, id: category.id } : r;
              }
              return createCategory(editionId, body);
            },
            (r) => {
              onSaved(r.id ?? category?.id ?? "");
              onOpenChange(false);
            },
            (r) => (r.fieldErrors ? setErrors(r.fieldErrors) : setErrors({ _: r.error })),
          );
        }}
      >
        {errors._ && <p role="alert" className="rounded-[8px] bg-danger-soft px-3 py-2 text-sm text-danger">{message(errors._)}</p>}
        <div className="grid grid-cols-[7rem_1fr] items-start gap-3">
          <Field label={t("code")} htmlFor="cat-code" error={fe(errors.code)} hint={t("formHint")}>
            <Input id="cat-code" placeholder={t("codeAuto")} className="h-11 font-mono uppercase placeholder:font-sans placeholder:normal-case" value={v.code} onChange={set("code")} maxLength={12} autoCapitalize="characters" aria-invalid={!!errors.code} aria-describedby={errors.code ? "cat-code-error" : undefined} />
          </Field>
          <Field label={t("name")} htmlFor="cat-name" required error={fe(errors.name)}>
            <Input id="cat-name" className="h-11" value={v.name} onChange={set("name")} maxLength={120} required />
          </Field>
        </div>
        <Field label={t("nameTa")} htmlFor="cat-nameTa">
          <Input id="cat-nameTa" lang="ta" className="h-11" value={v.nameTa} onChange={set("nameTa")} maxLength={120} />
        </Field>
        <AgeField mode={mode} onMode={setMode} value={age} note={parseAge(v.description) ? "" : v.description} onChange={(next) => { setAge(next); setAgeEdited(true); }} />
      </form>
    </Dialog>
  );
}

export type SchemeOption = { id: string; name: string; nameTa: string | null };

export function CompetitionDialog({
  open, onOpenChange, editionId, categoryId, schemes, locale, competition, like, onSaved,
}: {
  editionId: string;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  categoryId: string;
  /** a new event starts with the names of this one */
  like?: { code: string; name: string; nameTa: string | null; sitTogether?: boolean };
  schemes: SchemeOption[];
  locale: string;
  competition?: { id: string; code: string; name: string; nameTa: string | null; description: string | null; markingSchemeId: string; timeMinutes: number; timePerChild: boolean; roomIds: string[]; sitTogether: boolean };
  onSaved: () => void;
}) {
  const t = useTranslations("setup.competitions");
  const common = useTranslations("common");
  const fe = useFieldError();
  const { run, pending, message } = useRun();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [v, setV] = useState({
    code: competition?.code ?? like?.code ?? "",
    name: competition?.name ?? like?.name ?? "",
    nameTa: competition?.nameTa ?? like?.nameTa ?? "",
    description: competition?.description ?? "",
    markingSchemeId: competition?.markingSchemeId ?? "",
  });
  const [time, setTime] = useState({ minutes: competition?.timeMinutes ?? DEFAULT_MINUTES, perChild: competition?.timePerChild ?? false });
  const [roomIds, setRoomIds] = useState(competition?.roomIds ?? []);
  // sent only once touched, so a new age group keeps what the event already has
  const [sitting, setSitting] = useState<boolean>();
  const together = sitting ?? competition?.sitTogether ?? like?.sitTogether ?? false;
  const rooms = useApi<{ items: { id: string; name: string; capacity: number }[] }>(`/api/setup/list-rooms?editionId=${editionId}`).data?.items ?? [];
  const text = (k: keyof Names | "description") => (e: React.ChangeEvent<HTMLInputElement>) => setV((p) => ({ ...p, [k]: e.target.value }));

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={competition ? t("editTitle") : t("addTitle")}
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>{common("cancel")}</Button>
          <Button type="submit" form="competition-form" loading={pending}>{common("save")}</Button>
        </>
      }
    >
      <form
        id="competition-form"
        className="space-y-4 pb-2"
        onSubmit={(e) => {
          e.preventDefault();
          setErrors({});
          run(
            () => {
              const body = { ...v, timeMinutes: time.minutes, timePerChild: time.perChild, roomIds, sitTogether: sitting };
              return competition ? updateCompetition(competition.id, body) : createCompetition(categoryId, body);
            },
            () => {
              onSaved();
              onOpenChange(false);
            },
            (r) => (r.fieldErrors ? setErrors(r.fieldErrors) : setErrors({ _: r.error })),
          );
        }}
      >
        {errors._ && <p role="alert" className="rounded-[8px] bg-danger-soft px-3 py-2 text-sm text-danger">{message(errors._)}</p>}
        <div className="grid grid-cols-[7rem_1fr] items-start gap-3">
          <Field label={t("code")} htmlFor="comp-code" error={fe(errors.code)}>
            <Input id="comp-code" placeholder={t("codeAuto")} className="h-11 font-mono uppercase placeholder:font-sans placeholder:normal-case" value={v.code} onChange={text("code")} maxLength={12} autoCapitalize="characters" aria-invalid={!!errors.code} aria-describedby={errors.code ? "comp-code-error" : undefined} />
          </Field>
          <Field label={t("name")} htmlFor="comp-name" required error={fe(errors.name)}>
            <Input id="comp-name" className="h-11" value={v.name} onChange={text("name")} maxLength={120} required />
          </Field>
        </div>
        <Field label={t("nameTa")} htmlFor="comp-nameTa">
          <Input id="comp-nameTa" lang="ta" className="h-11" value={v.nameTa} onChange={text("nameTa")} maxLength={120} />
        </Field>
        <Field label={t("time")} htmlFor="comp-time" hint={t("timeHint")} error={fe(errors.timeMinutes)}>
          <div id="comp-time"><TimeField presets minutes={time.minutes} perChild={time.perChild} label={t("time")} onChange={(minutes, perChild) => setTime({ minutes, perChild })} /></div>
        </Field>
        <div className="flex items-center gap-2">
          <button type="button" role="switch" aria-checked={together} onClick={() => setSitting(!together)}
            className="press flex min-h-11 flex-1 items-center gap-3 rounded-[14px] border border-border bg-card px-3 text-left text-sm font-semibold">
            <Users className="size-4 shrink-0 text-primary" aria-hidden />
            <span className="flex-1">{t("together")}</span>
            <span aria-hidden className={cn("flex h-6 w-10 shrink-0 rounded-full p-0.5 transition-colors", together ? "justify-end bg-primary" : "justify-start bg-border")}><span className="size-5 rounded-full bg-white shadow" /></span>
          </button>
          <InfoHint>{t("togetherHint")}</InfoHint>
        </div>
        {rooms.length > 0 && (
          <Field label={t("rooms")} htmlFor="comp-rooms" hint={t("roomsHint")}>
            <div id="comp-rooms"><RoomPicker rooms={rooms} value={roomIds} label={t("rooms")} onChange={setRoomIds} /></div>
          </Field>
        )}
        {/* A new event only needs its name; the scheme is normally picked when its rounds are planned. */}
        {competition && (
          <Field label={t("scheme")} htmlFor="comp-scheme" hint={t("schemeHint")} error={fe(errors.markingSchemeId)}>
            <Select id="comp-scheme" className="h-11" value={v.markingSchemeId} onChange={(e) => setV((p) => ({ ...p, markingSchemeId: e.target.value }))}>
              <option value="">{t("schemeLater")}</option>
              {schemes.map((s) => (
                <option key={s.id} value={s.id}>{locale === "ta" && s.nameTa ? s.nameTa : s.name}</option>
              ))}
            </Select>
          </Field>
        )}
      </form>
    </Dialog>
  );
}
