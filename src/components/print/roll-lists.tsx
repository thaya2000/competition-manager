import type { DocT } from "@/lib/pdf/i18n";
import type { PrintContext, PrintRound } from "@/lib/api/planning-types";
import { DocHeader } from "./doc-header";
import { RoundMeta } from "./round-meta";

type Props = { ctx: PrintContext; rounds: PrintRound[]; t: DocT; locale: "en" | "ta" };

/** Attendance list: seat order with present / absent boxes and a signature column. */
export function AttendanceLists({ ctx, rounds, t, locale }: Props) {
  return (
    <>
      {rounds.map((round) => (
        <section key={round.id} className="pr-sheet">
          <DocHeader ctx={ctx} kind={t("attendance")} />
          <RoundMeta round={round} t={t} locale={locale} />
          <table className="pr-table pr-roll">
            <thead>
              <tr>
                <th className="num">{t("seat")}</th>
                <th>{t("index")}</th>
                <th>{t("name")}</th>
                <th>{t("school")}</th>
                <th>{t("grade")}</th>
                <th>{t("present")} / {t("absent")}</th>
                <th>{t("signature")}</th>
              </tr>
            </thead>
            <tbody>
              {round.seats.map((s) => (
                <tr key={s.seat}>
                  <td className="seat">{s.seat}</td>
                  <td className="idx">{s.indexNumber}</td>
                  <td className="nm">{s.name}</td>
                  <td>{s.school}</td>
                  <td>{s.grade}</td>
                  <td style={{ whiteSpace: "nowrap" }}>
                    <span className="pr-box" />{t("present")} <span className="pr-box" style={{ marginLeft: "2mm" }} />{t("absent")}
                  </td>
                  <td style={{ width: "28mm" }} />
                </tr>
              ))}
            </tbody>
          </table>
          <p className="pr-count">{t("participants", { count: round.seats.length })}</p>
          <div className="pr-foot">
            <div className="pr-sign">{t("signature")}</div>
            <div className="pr-sign">{t("date")}</div>
          </div>
        </section>
      ))}
    </>
  );
}

/** Door list: large, simple, posted at the room door. */
export function DoorLists({ ctx, rounds, t, locale }: Props) {
  return (
    <>
      {rounds.map((round) => (
        <section key={round.id} className="pr-sheet">
          <DocHeader ctx={ctx} kind={t("doorList")} />
          <RoundMeta round={round} t={t} locale={locale} />
          <table className="pr-table pr-door">
            <thead>
              <tr>
                <th className="num">{t("seat")}</th>
                <th>{t("index")}</th>
                <th>{t("name")}</th>
                <th>{t("school")}</th>
              </tr>
            </thead>
            <tbody>
              {round.seats.map((s) => (
                <tr key={s.seat}>
                  <td className="seat">{s.seat}</td>
                  <td className="idx">{s.indexNumber}</td>
                  <td className="nm">{s.name}</td>
                  <td>{s.school}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="pr-count">{t("participants", { count: round.seats.length })}</p>
        </section>
      ))}
    </>
  );
}
