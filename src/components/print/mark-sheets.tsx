import { formatMax, type DocT } from "@/lib/pdf/i18n";
import type { PrintContext, PrintRound } from "@/lib/api/planning-types";
import { DocHeader, MetaItem } from "./doc-header";
import { RoundMeta } from "./round-meta";

/** A4 portrait, one sheet per judge per round (README 9.15). */
export function MarkSheets({ ctx, rounds, t, locale, blank }: { ctx: PrintContext; rounds: PrintRound[]; t: DocT; locale: "en" | "ta"; /** leave the round details as lines to write on */ blank?: boolean }) {
  return (
    <>
      {rounds.flatMap((round) =>
        round.judges.map((j) => {
          const total = round.criteria.reduce((s, c) => s + c.max, 0);
          return (
            <section key={`${round.id}-${j.slot}`} className="pr-sheet pr-marksheet">
              <DocHeader ctx={ctx} kind={t("marksheet")} />
              <RoundMeta
                round={round}
                blank={blank}
                t={t}
                locale={locale}
                extra={
                  <MetaItem label={t("judge")} wide>
                    {t("judgeSlot", { slot: j.slot })}{j.name ? `, ${j.name}` : <span className="pr-fill" />}
                  </MetaItem>
                }
              />
              <table className={round.criteria.length > 5 ? "pr-table pr-marks pr-dense" : "pr-table pr-marks"}>
                <thead>
                  <tr>
                    <th className="num">{t("seat")}</th>
                    <th>{t("index")}</th>
                    <th>{t("name")}</th>
                    {round.criteria.map((c) => (
                      <th key={c.id} className="num">
                        {c.name}
                        <small>{t("max", { max: formatMax(c.max) })}</small>
                      </th>
                    ))}
                    <th className="num">
                      {t("total")}
                      <small>{t("max", { max: formatMax(total) })}</small>
                    </th>
                    <th>{t("remarks")}</th>
                  </tr>
                </thead>
                <tbody>
                  {round.seats.map((s) => (
                    <tr key={s.seat}>
                      <td className="seat">{s.seat}</td>
                      <td className="idx">{s.indexNumber}</td>
                      <td className="nm">{s.name}</td>
                      {round.criteria.map((c) => <td key={c.id} className="crit" />)}
                      <td className="tot" />
                      <td className="rem" />
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="pr-tail">
                <div className="pr-foot">
                  <div className="pr-sign">{t("judgeSignature")}</div>
                  <div className="pr-sign">{t("checkedBy")}</div>
                  <div className="pr-sign">{t("date")}</div>
                </div>
                <div className="pr-bottom">
                  <span>{ctx.editionName}</span>
                  <span>{[round.category, round.competition, t("judgeSlot", { slot: j.slot })].filter(Boolean).join(", ")}</span>
                </div>
              </div>
            </section>
          );
        }),
      )}
    </>
  );
}
