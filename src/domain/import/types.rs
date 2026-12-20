//! Port of `import/types.ts`: shared types of the registration import pipeline.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ImportField {
    FirstName,
    LastName,
    FirstNameTa,
    LastNameTa,
    DateOfBirth,
    School,
    Grade,
    Category,
    Competitions,
    Phone,
    GuardianName,
    GuardianPhone,
    Email,
    Address,
}

pub const IMPORT_FIELDS: [ImportField; 14] = [
    ImportField::FirstName,
    ImportField::LastName,
    ImportField::FirstNameTa,
    ImportField::LastNameTa,
    ImportField::DateOfBirth,
    ImportField::School,
    ImportField::Grade,
    ImportField::Category,
    ImportField::Competitions,
    ImportField::Phone,
    ImportField::GuardianName,
    ImportField::GuardianPhone,
    ImportField::Email,
    ImportField::Address,
];

pub const REQUIRED_FIELDS: [ImportField; 7] = [
    ImportField::FirstName,
    ImportField::LastName,
    ImportField::DateOfBirth,
    ImportField::School,
    ImportField::Grade,
    ImportField::Category,
    ImportField::Competitions,
];

/// `Record<ImportField, string>`
#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct RawRow {
    pub first_name: String,
    pub last_name: String,
    pub first_name_ta: String,
    pub last_name_ta: String,
    pub date_of_birth: String,
    pub school: String,
    pub grade: String,
    pub category: String,
    pub competitions: String,
    pub phone: String,
    pub guardian_name: String,
    pub guardian_phone: String,
    pub email: String,
    pub address: String,
}

impl RawRow {
    pub fn get(&self, f: ImportField) -> &str {
        match f {
            ImportField::FirstName => &self.first_name,
            ImportField::LastName => &self.last_name,
            ImportField::FirstNameTa => &self.first_name_ta,
            ImportField::LastNameTa => &self.last_name_ta,
            ImportField::DateOfBirth => &self.date_of_birth,
            ImportField::School => &self.school,
            ImportField::Grade => &self.grade,
            ImportField::Category => &self.category,
            ImportField::Competitions => &self.competitions,
            ImportField::Phone => &self.phone,
            ImportField::GuardianName => &self.guardian_name,
            ImportField::GuardianPhone => &self.guardian_phone,
            ImportField::Email => &self.email,
            ImportField::Address => &self.address,
        }
    }

    pub fn set(&mut self, f: ImportField, v: String) {
        match f {
            ImportField::FirstName => self.first_name = v,
            ImportField::LastName => self.last_name = v,
            ImportField::FirstNameTa => self.first_name_ta = v,
            ImportField::LastNameTa => self.last_name_ta = v,
            ImportField::DateOfBirth => self.date_of_birth = v,
            ImportField::School => self.school = v,
            ImportField::Grade => self.grade = v,
            ImportField::Category => self.category = v,
            ImportField::Competitions => self.competitions = v,
            ImportField::Phone => self.phone = v,
            ImportField::GuardianName => self.guardian_name = v,
            ImportField::GuardianPhone => self.guardian_phone = v,
            ImportField::Email => self.email = v,
            ImportField::Address => self.address = v,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum IssueCode {
    Required,
    InvalidDate,
    FutureDate,
    UnknownCategory,
    UnknownCompetition,
    InvalidPhone,
    InvalidEmail,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RowIssue {
    pub field: ImportField,
    pub code: IssueCode,
    /// The offending value, for display (e.g. the unknown competition code).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub value: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NormalizedRow {
    pub first_name: String,
    pub last_name: String,
    pub first_name_ta: String,
    pub last_name_ta: String,
    /// ISO yyyy-mm-dd
    pub date_of_birth: String,
    pub school: String,
    pub grade: String,
    pub category_id: String,
    pub category_code: String,
    pub competition_ids: Vec<String>,
    pub phone: String,
    pub guardian_name: String,
    pub guardian_phone: String,
    pub email: String,
    pub address: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "UPPERCASE")]
pub enum RowStatus {
    New,
    Matched,
    Duplicate,
    Error,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum CandidateRef {
    #[serde(rename_all = "camelCase")]
    Person { person_id: String },
    #[serde(rename_all = "camelCase")]
    Row { row_index: usize },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Strength {
    Exact,
    Likely,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Candidate {
    #[serde(rename = "ref")]
    pub ref_: CandidateRef,
    pub name: String,
    pub date_of_birth: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub school: Option<String>,
    pub strength: Strength,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportRowResult {
    /// 0-based index of the data row in the file
    pub index: usize,
    pub raw: RawRow,
    pub status: RowStatus,
    pub issues: Vec<RowIssue>,
    pub values: Option<NormalizedRow>,
    pub candidates: Vec<Candidate>,
    /// The person already has an entry in this edition (will be skipped).
    pub already_registered: bool,
}

/// What to do with a row when committing.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum RowDecision {
    New,
    #[serde(rename_all = "camelCase")]
    Person { person_id: String },
    #[serde(rename_all = "camelCase")]
    Row { row_index: usize },
}

impl From<CandidateRef> for RowDecision {
    fn from(r: CandidateRef) -> Self {
        match r {
            CandidateRef::Person { person_id } => RowDecision::Person { person_id },
            CandidateRef::Row { row_index } => RowDecision::Row { row_index },
        }
    }
}

pub fn empty_raw() -> RawRow {
    RawRow::default()
}
