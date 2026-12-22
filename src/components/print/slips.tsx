import { useTimeZone } from "next-intl";
import { formatDateTime, type DocT } from "@/lib/pdf/i18n";
import type { PrintContext, PrintSlip } from "@/lib/api/planning-types";

const PER_PAGE = 8; // 2 columns x 4 rows

/** Cut-out slips, 8 per A4 page. */
export function Slips({ ctx, slips, t, locale }: { ctx: PrintContext; slips: PrintSlip[]; t: DocT; locale: "en" | "ta" }) {
  const timeZone = useTimeZone();
  const pages: PrintSlip[][] = [];
  for (let i = 0; i < slips.length; i += PER_PAGE) pages.push(slips.slice(i, i + PER_PAGE));
  return (
    <>
      {pages.map((page, pi) => (
        <section key={pi} className="pr-sheet">
          <div className="pr-slips">
            {page.map((s) => (
              <article key={s.indexNumber} className="pr-slip">
                <div className="pr-slip-top">
                  <span className="pr-slip-ed">{ctx.editionName}</span>
                  <span className="pr-slip-cat">{s.category}</span>
                </div>
                <div className="pr-slip-idx">{s.indexNumber}</div>
                <div>
                  <div className="pr-slip-name">{s.name}</div>
                  <div className="pr-slip-sub">{[s.school, s.grade].filter(Boolean).join(" · ")}</div>
                </div>
                <ul>
                  {s.items.map((it, i) => (
                    <li key={i}>
                      <b>{it.competition}</b>
                      <span>
                        {[
                          it.room ?? t("toBeAnnounced"),
                          formatDateTime(it.scheduledAt, locale, timeZone),
                          it.seat != null ? `${t("seat")} ${it.seat}` : null,
                        ].filter(Boolean).join(" · ")}
                      </span>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}
