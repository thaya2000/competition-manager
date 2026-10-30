export const IMPORT_FIELDS = [
  "firstName",
  "lastName",
  "firstNameTa",
  "lastNameTa",
  "dateOfBirth",
  "school",
  "grade",
  "category",
  "competitions",
  "phone",
  "guardianName",
  "guardianPhone",
  "email",
  "address",
] as const;
export type ImportField = (typeof IMPORT_FIELDS)[number];

export const REQUIRED_FIELDS: ImportField[] = ["firstName", "lastName", "dateOfBirth", "school", "grade", "category", "competitions"];

export type RawRow = Record<ImportField, string>;

export type IssueCode =
  | "required"
  | "invalidDate"
  | "futureDate"
  | "unknownCategory"
  | "unknownCompetition"
  | "invalidPhone"
  | "invalidEmail";

export interface RowIssue {
  field: ImportField;
  code: IssueCode;
  /** The offending value, for display (e.g. the unknown competition code). */
  value?: string;
}

export interface NormalizedRow {
  firstName: string;
  lastName: string;
  firstNameTa: string;
  lastNameTa: string;
  /** ISO yyyy-mm-dd */
  dateOfBirth: string;
  school: string;
  grade: string;
  categoryId: string;
  categoryCode: string;
  competitionIds: string[];
  phone: string;
  guardianName: string;
  guardianPhone: string;
  email: string;
  address: string;
}

export type RowStatus = "NEW" | "MATCHED" | "DUPLICATE" | "ERROR";

export type CandidateRef = { kind: "person"; personId: string } | { kind: "row"; rowIndex: number };

export interface Candidate {
  ref: CandidateRef;
  name: string;
  dateOfBirth: string | null;
  school?: string;
  strength: "exact" | "likely";
}

export interface ImportRowResult {
  /** 0-based index of the data row in the file */
  index: number;
  raw: RawRow;
  status: RowStatus;
  issues: RowIssue[];
  values: NormalizedRow | null;
  candidates: Candidate[];
  /** The person already has an entry in this edition (will be skipped). */
  alreadyRegistered: boolean;
}

/** What to do with a row when committing. */
export type RowDecision = { kind: "new" } | { kind: "person"; personId: string } | { kind: "row"; rowIndex: number };

export function emptyRaw(): RawRow {
  return Object.fromEntries(IMPORT_FIELDS.map((f) => [f, ""])) as RawRow;
}
