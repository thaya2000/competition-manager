"use client";

import { useState } from "react";
import { useLocale } from "next-intl";
import { Loaded, StaffPage, useApi } from "@/components/setup/staff-page";
import { EditionWizard } from "@/components/setup/wizard";
import type { CloneSource, EditionRow } from "@/lib/api/setup-types";

function Wizard({ editions }: { editions: EditionRow[] }) {
  const locale = useLocale();
  const sources = useApi<{ items: CloneSource[] }>("/api/setup/list-clone-sources");
  // Fixed on arrival: creating the edition must not change what the open wizard shows.
  const [defaultYear] = useState(() => (editions[0]?.year ?? new Date().getFullYear() - 1) + 1);
  const [previous] = useState(() => editions[0]);
  return (
    <div className="mac-page mx-auto max-w-3xl">
      <Loaded query={sources}>{(d) => <EditionWizard sources={d?.items ?? []} locale={locale} defaultYear={defaultYear} previous={previous} editions={editions} />}</Loaded>
    </div>
  );
}

export default function NewEditionPage() {
  return <StaffPage need="setup.manage">{({ editions }) => <Wizard editions={editions} />}</StaffPage>;
}
