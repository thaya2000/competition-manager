export type ReportRow = {
  index: number;
  name: string;
  outcome: "CREATED" | "LINKED" | "SKIPPED" | "ERROR";
  /** Machine-readable reason (i18n key under import.report.reasons) */
  reason?: string;
  indexNumber?: string;
  personCode?: string;
  /** Lets a resumed run resolve "same as row N" decisions. */
  personId?: string;
};
