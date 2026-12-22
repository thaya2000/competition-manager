"use client";

import { Suspense, useSyncExternalStore } from "react";
import { useSearchParams } from "next/navigation";
import { BadgeCheck, SearchX } from "lucide-react";
import { MemorialCrest, MemorialPage } from "@/components/memorial";
import { Loaded, useApi } from "@/components/setup/staff-page";
import { ordinal } from "@/domain/certificates";
import en from "../../../messages/en/certificates.json";
import ta from "../../../messages/ta/certificates.json";

const MSG = { en: en.verify, ta: ta.verify };

type Verification = {
  serial: string;
  kind: "WINNER" | "PARTICIPATION";
  place: number | null;
  entry: {
    person: { firstName: string; lastName: string; firstNameTa: string | null; lastNameTa: string | null };
    ageCategory: { name: string; nameTa: string | null };
    edition: { year: number };
  };
  participation: { competition: { name: string; nameTa: string | null } } | null;
};

// Public page: only name, competition, place and year are exposed (no DOB, phone or school).
function Certificate({ cert }: { cert: Verification | null }) {
  const lang = useSearchParams().get("lang") === "ta" ? "ta" : "en";
  const m = MSG[lang];
  const pick = (a: string, b?: string | null) => (lang === "ta" && b ? b : a);

  let rows: { label: string; value: string }[] = [];
  if (cert) {
    const p = cert.entry.person;
    const name = lang === "ta" && p.firstNameTa ? [p.firstNameTa, p.lastNameTa].filter(Boolean).join(" ") : `${p.firstName} ${p.lastName}`;
    rows = [
      { label: m.name, value: name },
      ...(cert.participation ? [{ label: m.competition, value: pick(cert.participation.competition.name, cert.participation.competition.nameTa) }] : []),
      { label: m.category, value: pick(cert.entry.ageCategory.name, cert.entry.ageCategory.nameTa) },
      { label: m.result, value: cert.kind === "WINNER" && cert.place ? m.place.replace("{ordinal}", ordinal(cert.place, lang)) : m.participation },
      { label: m.year, value: String(cert.entry.edition.year) },
      { label: m.serial, value: cert.serial },
    ];
  }

  return (
    <MemorialPage lang={lang}>
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col justify-center gap-4 px-4 py-10 pb-[calc(env(safe-area-inset-bottom)+2.5rem)]">
      <div className="flex justify-end gap-1 text-sm" aria-label={m.language}>
        {(["en", "ta"] as const).map((l) => (
          <a key={l} href={`?lang=${l}`} className={`press inline-flex min-h-11 min-w-11 items-center justify-center rounded-full px-3 ${l === lang ? "bg-primary-soft font-medium text-primary" : "text-muted"}`}>
            {l === "en" ? "English" : "தமிழ்"}
          </a>
        ))}
      </div>
      <MemorialCrest lang={lang} size="sm" />
      <div className="memorial-glass p-6 sm:p-8">
        <p className="text-sm font-medium text-muted">{m.title}</p>
        {cert ? (
          <>
            <div className="mt-3 flex items-center gap-3 text-success">
              <BadgeCheck className="size-8 shrink-0" aria-hidden />
              <h1 className="text-2xl font-semibold">{m.valid}</h1>
            </div>
            <p className="mt-1 text-sm text-muted">{m.validDesc}</p>
            <dl className="mt-6 divide-y divide-border">
              {rows.map((r) => (
                <div key={r.label} className="py-3">
                  <dt className="text-xs uppercase tracking-wide text-muted">{r.label}</dt>
                  <dd className="mt-0.5 break-words text-lg font-medium">{r.value}</dd>
                </div>
              ))}
            </dl>
          </>
        ) : (
          <>
            <div className="mt-3 flex items-center gap-3 text-danger">
              <SearchX className="size-8 shrink-0" aria-hidden />
              <h1 className="text-2xl font-semibold">{m.invalid}</h1>
            </div>
            <p className="mt-2 text-sm text-muted">{m.invalidDesc}</p>
          </>
        )}
      </div>
    </main>
    </MemorialPage>
  );
}

function Lookup({ code }: { code: string }) {
  const valid = /^[A-Za-z0-9]{6,32}$/.test(code);
  const query = useApi<Verification>(valid ? `/api/certificates/get-verification?code=${code.toUpperCase()}` : null);
  if (!valid) return <Certificate cert={null} />;
  return <Loaded query={query}>{(cert) => <Certificate cert={cert} />}</Loaded>;
}

const noSubscribe = () => () => {};

/** Printed certificates link to /verify/<code>; the server answers every such address with this page. */
export default function VerifyPage() {
  const code = useSyncExternalStore(noSubscribe, () => window.location.pathname.split("/")[2] ?? "", () => null);
  if (code === null) return null;
  return (
    <Suspense>
      <Lookup code={code} />
    </Suspense>
  );
}
