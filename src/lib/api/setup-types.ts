/** Shapes returned by the Rust setup, scheme and template endpoints (docs/openapi.yaml). */
import type { SchemeUsage } from "@/domain";

export type EditionRow = {
  id: string;
  year: number;
  name: string;
  nameTa: string | null;
  status: "DRAFT" | "REGISTRATION" | "PLANNING" | "COMPETING" | "RESULTS" | "ARCHIVED";
  startDate: string | null;
  endDate: string | null;
  venue: string | null;
  indexPattern: string;
  sequenceScope: "EDITION" | "CATEGORY";
  rankingMode: "STANDARD" | "DENSE";
  formatThreshold: number;
  participationCertsForAbsent: boolean;
  publicResultsEnabled: boolean;
  logoUrl: string | null;
  avatarUrl: string | null;
  memorialText: string | null;
  memorialTextTa: string | null;
  _count: { ageCategories: number; entries: number; rooms: number; markingSchemes: number };
};

export type CompetitionNode = {
  id: string;
  code: string;
  name: string;
  nameTa: string | null;
  description: string | null;
  format: "SINGLE" | "HEATS_FINAL" | null;
  winnerPlaces: number;
  defaultJudges: number;
  timeMinutes: number;
  timePerChild: boolean;
  roomIds: string[];
  sitTogether: boolean;
  markingScheme: { id: string; name: string; nameTa: string | null } | null;
  participants: number;
};

export type CategoryNode = {
  id: string;
  code: string;
  name: string;
  nameTa: string | null;
  description: string | null;
  entryCount: number;
  competitions: CompetitionNode[];
};

export type SchemeOption = { id: string; name: string; nameTa: string | null };
export type RoomRow = { id: string; name: string; building: string | null; capacity: number; notes: string | null; roundCount: number };
export type CloneSource = {
  id: string;
  year: number;
  name: string;
  nameTa: string | null;
  counts: { categories: number; competitions: number; schemes: number; rooms: number; templates: number };
};

export type SchemeListItem = {
  id: string;
  name: string;
  nameTa: string | null;
  criteriaCount: number;
  total: number;
  competitions: number;
  rounds: number;
  locked: boolean;
};

export type SchemeDetail = {
  id: string;
  editionId: string;
  name: string;
  nameTa: string;
  criteria: { id: string; name: string; nameTa: string; description: string; maxMarks: number; step: number }[];
  usage: SchemeUsage;
};

export type CertificateWords = { title: string; lead: string; body: string; signer1: string; signer2: string; dateLabel: string; serialLabel: string };
export type CertificateDesign = {
  words: CertificateWords;
  colour: string | null;
  logo: string | null;
  customHtml: string | null;
  showLogo: boolean; border: boolean; corners: boolean; school: boolean; date: boolean; sign1: boolean; sign2: boolean; verify: boolean;
};

export type Template = {
  id: string;
  editionId: string;
  name: string;
  kind: "WINNER" | "PARTICIPATION";
  locale: string;
  isDefault: boolean;
  html: string;
  css: string | null;
  backgroundUrl: string | null;
  pageSize: string;
  orientation: string;
  design?: CertificateDesign | null;
  _count?: { certificates: number };
};
