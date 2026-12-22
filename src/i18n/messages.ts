// One entry per file in messages/<locale>/ (a test checks none is missing).
import en_admin from "../../messages/en/admin.json";
import en_certificates from "../../messages/en/certificates.json";
import en_common from "../../messages/en/common.json";
import en_dashboard from "../../messages/en/dashboard.json";
import en_entries from "../../messages/en/entries.json";
import en_import from "../../messages/en/import.json";
import en_judge from "../../messages/en/judge.json";
import en_judges from "../../messages/en/judges.json";
import en_marks from "../../messages/en/marks.json";
import en_planning from "../../messages/en/planning.json";
import en_print from "../../messages/en/print.json";
import en_register from "../../messages/en/register.json";
import en_results from "../../messages/en/results.json";
import en_schemes from "../../messages/en/schemes.json";
import en_seating from "../../messages/en/seating.json";
import en_setup from "../../messages/en/setup.json";
import en_timetable from "../../messages/en/timetable.json";
import en_ui from "../../messages/en/ui.json";
import ta_admin from "../../messages/ta/admin.json";
import ta_certificates from "../../messages/ta/certificates.json";
import ta_common from "../../messages/ta/common.json";
import ta_dashboard from "../../messages/ta/dashboard.json";
import ta_entries from "../../messages/ta/entries.json";
import ta_import from "../../messages/ta/import.json";
import ta_judge from "../../messages/ta/judge.json";
import ta_judges from "../../messages/ta/judges.json";
import ta_marks from "../../messages/ta/marks.json";
import ta_planning from "../../messages/ta/planning.json";
import ta_print from "../../messages/ta/print.json";
import ta_register from "../../messages/ta/register.json";
import ta_results from "../../messages/ta/results.json";
import ta_schemes from "../../messages/ta/schemes.json";
import ta_seating from "../../messages/ta/seating.json";
import ta_setup from "../../messages/ta/setup.json";
import ta_timetable from "../../messages/ta/timetable.json";
import ta_ui from "../../messages/ta/ui.json";

export const locales = ["en", "ta"] as const;
export type Locale = (typeof locales)[number];
export const LOCALE_COOKIE = "cm_locale";

export const messages = {
  en: { admin: en_admin, certificates: en_certificates, common: en_common, dashboard: en_dashboard, entries: en_entries, import: en_import, judge: en_judge, judges: en_judges, marks: en_marks, planning: en_planning, print: en_print, register: en_register, results: en_results, schemes: en_schemes, seating: en_seating, setup: en_setup, timetable: en_timetable, ui: en_ui },
  ta: { admin: ta_admin, certificates: ta_certificates, common: ta_common, dashboard: ta_dashboard, entries: ta_entries, import: ta_import, judge: ta_judge, judges: ta_judges, marks: ta_marks, planning: ta_planning, print: ta_print, register: ta_register, results: ta_results, schemes: ta_schemes, seating: ta_seating, setup: ta_setup, timetable: ta_timetable, ui: ta_ui },
};
