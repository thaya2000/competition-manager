"use client";

import { useRef, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";

export function PeopleSearch() {
  const t = useTranslations("entries.people");
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [q, setQ] = useState(sp.get("q") ?? "");
  const [pending, start] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const onChange = (v: string) => {
    setQ(v);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const next = new URLSearchParams();
      if (v.trim()) next.set("q", v.trim());
      start(() => router.replace(next.size ? `${pathname}?${next}` : pathname, { scroll: false }));
    }, 350);
  };

  return (
    <div className="relative mb-4" aria-busy={pending}>
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
      <Input type="search" inputMode="search" aria-label={t("search")} placeholder={t("search")} className="h-11 pl-9 text-base" value={q} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}
