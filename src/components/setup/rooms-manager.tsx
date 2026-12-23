"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useTranslations } from "next-intl";
import { DoorOpen, Pencil, Plus, Trash2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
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

  return (
    <div className="space-y-4">
      {rooms.length === 0 ? (
        <EmptyState icon={<DoorOpen />} title={t("emptyTitle")} description={t("emptyDesc")} actions={<Button size="lg" onClick={() => setDialog({})}><Plus /> {t("add")}</Button>} />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="nums text-sm text-muted">{t("summary", { rooms: rooms.length, seats: total })}</p>
            <Button size="lg" onClick={() => setDialog({})}><Plus /> {t("add")}</Button>
          </div>
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {rooms.map((r) => (
              <li key={r.id}>
                <Card className="flex h-full flex-col gap-3 p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="break-words text-base font-semibold">{r.name}</h3>
                      {r.building && <p className="break-words text-sm text-muted">{r.building}</p>}
                    </div>
                    <div className="-mr-2 -mt-2 flex shrink-0">
                      <Button variant="ghost" size="icon" className="size-11" onClick={() => setDialog({ room: r })} aria-label={`${common("edit")}: ${r.name}`}><Pencil /></Button>
                      <Button variant="ghost" size="icon" className="size-11 text-danger" onClick={() => setDel(r)} aria-label={`${common("delete")}: ${r.name}`}><Trash2 /></Button>
                    </div>
                  </div>
                  <p className="flex items-center gap-2 text-sm"><Users className="size-4 text-muted" aria-hidden /><span className="nums text-lg font-semibold">{r.capacity}</span><span className="text-muted">{t("seats")}</span></p>
                  {r.notes && <p className="break-words text-sm text-muted">{r.notes}</p>}
                </Card>
              </li>
            ))}
          </ul>
          <p className="text-sm text-muted">{t("next")}</p>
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
