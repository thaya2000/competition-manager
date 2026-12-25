/** Shapes returned by the Rust registration, people, entry and import endpoints (docs/openapi.yaml). */
type Names = { firstName: string; lastName: string; firstNameTa: string | null; lastNameTa: string | null };
type Named = { id: string; name: string; nameTa: string | null };

export type PersonDetails = Names & {
  id: string;
  personCode: string;
  /** ISO date (YYYY-MM-DD) */
  dateOfBirth: string;
  phone: string | null;
  email: string | null;
  guardianName: string | null;
  guardianPhone: string | null;
  address: string | null;
};

export type PersonMatch = PersonDetails & {
  score: number;
  /** Most recent entry from any edition other than the one being registered into. */
  last: { year: number; school: string; grade: string; categoryName: string; categoryNameTa: string | null } | null;
  /** Set when the person already has an entry in the target edition. */
  registered: { entryId: string; indexNumber: string } | null;
};

export type EntryCategory = Named & { code: string; competitions: (Named & { code?: string })[] };
export type FilterOptions = { categories: EntryCategory[]; schools: string[] };

export type EntryItem = {
  id: string;
  indexNumber: string;
  school: string;
  grade: string;
  status: "REGISTERED" | "WITHDRAWN";
  person: Names;
  ageCategory: Named & { code: string };
  participations: { competition: Named & { sortOrder: number } }[];
};

export type EntryDetail = {
  id: string;
  editionId: string;
  indexNumber: string;
  status: "REGISTERED" | "WITHDRAWN";
  source: "MANUAL" | "IMPORT" | "ONLINE";
  school: string;
  grade: string;
  notes: string;
  certificateLocale: string;
  ageCategoryId: string;
  createdAt: string;
  person: Names & { id: string; personCode: string; dateOfBirth: string; phone: string | null };
  competitionIds: string[];
  categories: EntryCategory[];
  seatedByCompetition: Record<string, boolean>;
};

export type SlipEntry = {
  id: string;
  indexNumber: string;
  school: string;
  grade: string;
  person: Names & { personCode: string };
  edition: { name: string; nameTa: string | null };
  category: { name: string; nameTa: string | null };
  participations: { competition: Named }[];
};

export type PersonRow = Names & { id: string; personCode: string; dateOfBirth: string; phone: string | null; lastSchool: string | null; years: number[] };
export type PersonBrief = Names & { id: string; personCode: string; dateOfBirth: string; entryCount: number };

export type PersonProfile = Names & {
  id: string;
  personCode: string;
  dateOfBirth: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  guardianName: string | null;
  guardianPhone: string | null;
  notes: string | null;
  entries: {
    id: string;
    indexNumber: string;
    school: string;
    grade: string;
    status: "REGISTERED" | "WITHDRAWN";
    edition: Named & { year: number };
    category: { code: string; name: string; nameTa: string | null };
    certificates: { id: string; serial: string; kind: "WINNER" | "PARTICIPATION"; place: number | null; participationId: string | null }[];
    competitions: {
      id: string;
      withdrawn: boolean;
      competition: Named;
      place: number | null;
      result: { round: string; rank: number | null; average: number } | null;
    }[];
  }[];
};

export type MergePreview =
  | { error: "same" | "missing" }
  | {
      error: null;
      keep: Names & { id: string };
      remove: Names & { id: string; personCode: string; entries: { id: string; year: number; indexNumber: string; school: string; category: string }[] };
      conflictYears: number[];
    };

export type ImportBatch = { id: string; fileName: string; createdAt: string; createdCount: number; skippedCount: number };
