"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useTranslations } from "next-intl";
import { Building2, DoorOpen, Pencil, Plus, Trash2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CATEGORY_COLOURS } from "@/components/category-colours";
import { InfoHint } from "@/components/ui/info-hint";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Textarea } from "@/components/ui/input";
import { EmptyState } from "@/components/states";
import { createRoom, deleteRoom, updateRoom } from "@/lib/api/setup";
import type { RoomRow } from "@/lib/api/setup-types";
import { ConfirmDelete } from "./confirm-delete";
import { useRun } from "./use-run";

function RoomDialog({ editionId, room, onClose }: { editionId: string; room?: RoomRow; onClose: () => void }) {
  const t = useTranslations("setup.rooms");
  const common = useTranslations("common");
  const errs = useTranslations("setup.errors");
  const router = useRouter();
  const { run, pending, message } = useRun();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [v, setV] = useState({ name: room?.name ?? "", building: room?.building ?? "", capacity: room?.capacity ?? 30, notes: room?.notes ?? "" });
  const fe = (k: string) => (errors[k] ? (errs.has(errors[k]) ? errs(errors[k]) : errs("invalid")) : undefined);

  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={room ? t("editTitle") : t("addTitle")}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{common("cancel")}</Button>
          <Button type="submit" form="room-form" loading={pending}>{common("save")}</Button>
        </>
      }
    >
      <form
        id="room-form"
        className="space-y-4 pb-2"
        onSubmit={(e) => {
          e.preventDefault();
          setErrors({});
          run(
            () => (room ? updateRoom(room.id, v) : createRoom(editionId, v)),
            () => {
              router.refresh();
              onClose();
            },
            (r) => (r.fieldErrors ? setErrors(r.fieldErrors) : setErrors({ _: r.error })),
          );
        }}
      >
        {errors._ && <p role="alert" className="rounded-[8px] bg-danger-soft px-3 py-2 text-sm text-danger">{message(errors._)}</p>}
        <Field label={t("name")} htmlFor="room-name" required error={fe("name")}>
          <Input id="room-name" className="h-11" value={v.name} onChange={(e) => setV((p) => ({ ...p, name: e.target.value }))} maxLength={80} required autoFocus />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("building")} htmlFor="room-building">
            <Input id="room-building" className="h-11" value={v.building} onChange={(e) => setV((p) => ({ ...p, building: e.target.value }))} maxLength={80} />
          </Field>
          <Field label={t("capacity")} htmlFor="room-capacity" required error={fe("capacity")} hint={t("capacityHint")}>
            <Input id="room-capacity" type="number" inputMode="numeric" min={1} className="nums h-11" value={v.capacity} onChange={(e) => setV((p) => ({ ...p, capacity: Number(e.target.value) }))} required />
          </Field>
        </div>
        <Field label={t("notes")} htmlFor="room-notes">
          <Textarea id="room-notes" value={v.notes} onChange={(e) => setV((p) => ({ ...p, notes: e.target.value }))} maxLength={300} />
        </Field>
      </form>
    </Dialog>
  );
}

export function RoomsManager({ editionId, rooms }: { editionId: string; rooms: RoomRow[] }) {
  const t = useTranslations("setup.rooms");
  const common = useTranslations("common");
  const router = useRouter();
  const { run, pending } = useRun();
  const [dialog, setDialog] = useState<{ room?: RoomRow } | null>(null);
  const [del, setDel] = useState<RoomRow | null>(null);
  const total = rooms.reduce((n, r) => n + r.capacity, 0);
  const largest = Math.max(1, ...rooms.map((r) => r.capacity));
  // biggest building first, rooms in name order ("Room 2" before "Room 10")
  const groups = [...new Set(rooms.map((r) => r.building ?? ""))]
    .map((name) => {
      const own = rooms.filter((r) => (r.building ?? "") === name).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
      return { name, rooms: own, seats: own.reduce((n, r) => n + r.capacity, 0) };
    })
    .sort((a, b) => b.seats - a.seats);

  return (
    <div className="space-y-4">
      {rooms.length === 0 ? (
        <EmptyState icon={<DoorOpen />} title={t("emptyTitle")} description={t("emptyDesc")} actions={<Button size="lg" onClick={() => setDialog({})}><Plus /> {t("add")}</Button>} />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <dl className="flex flex-wrap gap-3">
              {([[DoorOpen, t("statRooms"), rooms.length], [Users, t("statSeats"), total], [Building2, t("statBuildings"), groups.filter((g) => g.name).length]] as const).map(([Icon, label, value]) => (
                <div key={label} className="flex items-center gap-2.5 rounded-full border border-border bg-card py-1.5 pl-1.5 pr-4 shadow-sm">
                  <span aria-hidden className="flex size-8 items-center justify-center rounded-full bg-primary-soft text-primary"><Icon className="size-4" /></span>
                  <dd className="nums order-1 text-lg font-bold leading-none">{value}</dd>
                  <dt className="order-2 text-xs font-medium text-muted">{label}</dt>
                </div>
              ))}
            </dl>
            <Button size="lg" className="ml-auto min-h-11 rounded-full px-5" onClick={() => setDialog({})}><Plus /> {t("add")}</Button>
          </div>
          {groups.map((g, i) => {
            const colour = CATEGORY_COLOURS[i % CATEGORY_COLOURS.length];
            return (
              <section key={g.name} aria-label={g.name || t("noBuilding")} className="rounded-[20px] border border-border/60 bg-card/60 p-3 shadow-sm">
                <h2 className="mb-2.5 flex flex-wrap items-center gap-x-2 px-1 text-sm font-bold">
                  <Building2 className="size-4" style={{ color: colour }} aria-hidden />{g.name || t("noBuilding")}
                  <span className="nums text-xs font-medium text-muted">{t("group", { rooms: g.rooms.length, seats: g.seats })}</span>
                </h2>
                <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {g.rooms.map((r) => (
                    <li key={r.id} className="rounded-[16px] border border-border bg-card p-3 shadow-sm transition-shadow [@media(hover:hover)]:hover:shadow-[var(--shadow-md)]">
                      <div className="flex items-center gap-2">
                        <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-[12px]" style={{ background: `color-mix(in srgb, ${colour} 14%, var(--card))`, color: colour }}><DoorOpen className="size-5" /></span>
                        <h3 className="min-w-0 break-words text-[15px] font-bold leading-tight">{r.name}</h3>
                        {r.notes && <InfoHint>{r.notes}</InfoHint>}
                        <div className="-mr-2 ml-auto flex shrink-0">
                          <Button variant="ghost" size="icon" className="size-11 text-muted" onClick={() => setDialog({ room: r })} aria-label={`${common("edit")}: ${r.name}`}><Pencil /></Button>
                          <Button variant="ghost" size="icon" className="size-11 text-muted [@media(hover:hover)]:hover:text-danger" onClick={() => setDel(r)} aria-label={`${common("delete")}: ${r.name}`}><Trash2 /></Button>
                        </div>
                      </div>
                      <div className="mt-2 flex items-center gap-3">
                        <p className="flex items-baseline gap-1"><span className="nums text-2xl font-bold leading-none">{r.capacity}</span><span className="text-xs text-muted">{t("seats")}</span></p>
                        {/* size at a glance, against the largest room */}
                        <span aria-hidden className="h-1.5 flex-1 overflow-hidden rounded-full bg-background"><span className="block h-full rounded-full" style={{ width: `${Math.max(6, (r.capacity / largest) * 100)}%`, background: colour }} /></span>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </>
      )}
      {dialog && <RoomDialog key={dialog.room?.id ?? "new"} editionId={editionId} room={dialog.room} onClose={() => setDialog(null)} />}
      <ConfirmDelete
        open={!!del}
        onOpenChange={(o) => !o && setDel(null)}
        title={t("deleteTitle", { name: del?.name ?? "" })}
        description={t("deleteDesc")}
        pending={pending}
        onConfirm={() =>
          del &&
          run(
            () => deleteRoom(del.id),
            () => {
              setDel(null);
              router.refresh();
            },
            (r) => {
              setDel(null);
              toast.error(r.error === "inUse" ? t("deleteBlocked") : t("deleteFailed"));
            },
          )
        }
      />
    </div>
  );
}
