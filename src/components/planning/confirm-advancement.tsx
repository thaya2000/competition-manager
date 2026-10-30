"use client";

import { Check } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { confirmAdvancement } from "@/server/actions/advancement";

const KEYS = ["invalid", "notFound", "notHeats", "heatsNotLocked", "finalSeated", "nobodyAdvances"];

export function ConfirmAdvancement({ competitionId, redo, disabled }: { competitionId: string; redo: boolean; disabled: boolean }) {
  const t = useTranslations("planning.advancement");
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      size="lg"
      loading={pending}
      disabled={disabled}
      onClick={() =>
        start(async () => {
          const r = await confirmAdvancement({ competitionId });
          if (r.ok) {
            toast.success(t(redo ? "redone" : "confirmed"));
            router.refresh();
          } else toast.error(t(`errors.${KEYS.includes(r.error) ? r.error : "invalid"}`));
        })
      }
    >
      <Check aria-hidden /> {t(redo ? "redo" : "confirm")}
    </Button>
  );
}
