//! Port of `import/match.ts`: match import rows against known people and earlier rows.

use super::types::{Candidate, CandidateRef, ImportRowResult, NormalizedRow, RowDecision, RowStatus, Strength};
use crate::domain::duplicates::{find_duplicates, DuplicateCandidate, PersonRef};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

/// `KnownPerson extends PersonLike { school? }`
#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct KnownPerson {
    pub id: String,
    pub first_name: String,
    pub last_name: String,
    pub date_of_birth: Option<String>,
    #[serde(default)]
    pub phone: Option<String>,
    #[serde(default)]
    pub school: Option<String>,
}

impl PersonRef for KnownPerson {
    fn id(&self) -> Option<&str> {
        Some(&self.id)
    }
    fn first_name(&self) -> &str {
        &self.first_name
    }
    fn last_name(&self) -> &str {
        &self.last_name
    }
    fn date_of_birth(&self) -> Option<&str> {
        self.date_of_birth.as_deref()
    }
    fn phone(&self) -> Option<&str> {
        self.phone.as_deref()
    }
}

fn candidates_from(values: &NormalizedRow, people: &[KnownPerson], make_ref: impl Fn(&KnownPerson) -> CandidateRef) -> Vec<Candidate> {
    let probe = DuplicateCandidate {
        id: None,
        first_name: values.first_name.clone(),
        last_name: values.last_name.clone(),
        date_of_birth: Some(values.date_of_birth.clone()),
        phone: Some(values.phone.clone()),
    };
    let r = find_duplicates(&probe, people);
    let to_c = |p: &KnownPerson, strength: Strength| Candidate {
        ref_: make_ref(p),
        name: format!("{} {}", p.first_name, p.last_name),
        date_of_birth: p.date_of_birth.clone(),
        school: p.school.clone(),
        strength,
    };
    r.exact
        .iter()
        .map(|p| to_c(p, Strength::Exact))
        .chain(r.likely.iter().map(|p| to_c(p, Strength::Likely)))
        .collect()
}

/// Candidates among people already in the database (exact first).
pub fn match_people(values: &NormalizedRow, people: &[KnownPerson]) -> Vec<Candidate> {
    candidates_from(values, people, |p| CandidateRef::Person { person_id: p.id.clone() })
}

/// Returns NEW, MATCHED or DUPLICATE.
pub fn status_from_candidates(c: &[Candidate]) -> RowStatus {
    if c.iter().any(|x| x.strength == Strength::Exact) {
        return RowStatus::Matched;
    }
    if c.is_empty() { RowStatus::New } else { RowStatus::Duplicate }
}

/// Recomputes candidates that point at earlier rows of the same file. Rows already
/// matched to a database person are left alone. Pure; rows must be sorted by index.
pub fn mark_in_file_duplicates(rows: &[ImportRowResult]) -> Vec<ImportRowResult> {
    let mut earlier: Vec<KnownPerson> = Vec::new();
    rows.iter()
        .map(|r| {
            let Some(values) = r.values.as_ref().filter(|_| r.status != RowStatus::Error) else {
                return r.clone();
            };
            let person_cands: Vec<Candidate> = r.candidates.iter().filter(|c| matches!(c.ref_, CandidateRef::Person { .. })).cloned().collect();
            let mut next = ImportRowResult { candidates: person_cands.clone(), status: status_from_candidates(&person_cands), ..r.clone() };
            if next.status != RowStatus::Matched {
                let row_cands = candidates_from(values, &earlier, |p| CandidateRef::Row { row_index: p.id.parse().unwrap_or(0) });
                let mut cands = person_cands;
                cands.extend(row_cands);
                next.status = status_from_candidates(&cands);
                next.candidates = cands;
            }
            earlier.push(KnownPerson {
                id: r.index.to_string(),
                first_name: values.first_name.clone(),
                last_name: values.last_name.clone(),
                date_of_birth: Some(values.date_of_birth.clone()),
                phone: Some(values.phone.clone()),
                school: Some(values.school.clone()),
            });
            next
        })
        .collect()
}

/// Default decision per row, or None when the user must choose (or the row is skipped).
pub fn default_decision(r: &ImportRowResult) -> Option<RowDecision> {
    match r.status {
        RowStatus::New => Some(RowDecision::New),
        RowStatus::Matched => r.candidates.iter().find(|x| x.strength == Strength::Exact).map(|c| c.ref_.clone().into()),
        _ => None,
    }
}

fn same_ref(a: &CandidateRef, b: &RowDecision) -> bool {
    match (a, b) {
        (CandidateRef::Person { person_id: x }, RowDecision::Person { person_id: y }) => x == y,
        (CandidateRef::Row { row_index: x }, RowDecision::Row { row_index: y }) => x == y,
        _ => false,
    }
}

/// Keeps earlier choices that are still valid for the (re-)matched rows and fills in defaults.
pub fn reconcile_decisions(rows: &[ImportRowResult], prev: &HashMap<usize, RowDecision>) -> HashMap<usize, RowDecision> {
    let mut out = HashMap::new();
    for r in rows {
        if r.status == RowStatus::Error {
            continue;
        }
        let kept = prev.get(&r.index).filter(|p| matches!(p, RowDecision::New) || r.candidates.iter().any(|c| same_ref(&c.ref_, p)));
        if let Some(d) = kept.cloned().or_else(|| default_decision(r)) {
            out.insert(r.index, d);
        }
    }
    out
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportSummary {
    pub total: usize,
    pub create_people: usize,
    pub link_people: usize,
    pub already_registered: usize,
    pub errors: usize,
    pub undecided: usize,
}

pub fn summarize_import(rows: &[ImportRowResult], decisions: &HashMap<usize, RowDecision>) -> ImportSummary {
    let mut s = ImportSummary { total: rows.len(), ..Default::default() };
    for r in rows {
        if r.status == RowStatus::Error {
            s.errors += 1;
            continue;
        }
        match decisions.get(&r.index) {
            None => s.undecided += 1,
            Some(RowDecision::New) => s.create_people += 1,
            Some(RowDecision::Person { .. }) if r.already_registered => s.already_registered += 1,
            Some(_) => s.link_people += 1,
        }
    }
    s
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::import::resolve::test_fixtures::{categories, competitions};
    use crate::domain::import::types::RawRow;
    use crate::domain::import::validate::{validate_row, ValidationContext};

    fn ctx() -> ValidationContext {
        ValidationContext { categories: categories(), competitions: competitions(), today: Some("2026-06-01".into()) }
    }
    fn raw(f: impl FnOnce(&mut RawRow)) -> RawRow {
        let mut r = RawRow {
            first_name: "Arun".into(),
            last_name: "S".into(),
            school: "Hindu College".into(),
            grade: "Grade 6".into(),
            date_of_birth: "2014-03-12".into(),
            category: "JR".into(),
            competitions: "SPEECH".into(),
            ..Default::default()
        };
        f(&mut r);
        r
    }
    fn person(id: &str, first: &str, last: &str, dob: &str) -> KnownPerson {
        KnownPerson { id: id.into(), first_name: first.into(), last_name: last.into(), date_of_birth: Some(dob.into()), ..Default::default() }
    }
    /// `mk` of the TS tests: status NEW always.
    fn mk_new(index: usize, f: impl FnOnce(&mut RawRow)) -> ImportRowResult {
        let r = raw(f);
        let v = validate_row(&r, &ctx());
        ImportRowResult { index, raw: r, status: RowStatus::New, issues: v.issues, values: v.values, candidates: vec![], already_registered: false }
    }
    /// `mk` of the reconcile test: ERROR when validation fails.
    fn mk_checked(index: usize, f: impl FnOnce(&mut RawRow)) -> ImportRowResult {
        let r = raw(f);
        let v = validate_row(&r, &ctx());
        let status = if v.values.is_some() { RowStatus::New } else { RowStatus::Error };
        ImportRowResult { index, raw: r, status, issues: v.issues, values: v.values, candidates: vec![], already_registered: false }
    }
    fn statuses(rows: &[ImportRowResult]) -> Vec<RowStatus> {
        rows.iter().map(|r| r.status).collect()
    }

    #[test]
    fn classifies_exact_and_likely_matches() {
        let values = validate_row(&raw(|_| {}), &ctx()).values.unwrap();
        let exact = match_people(&values, &[person("x", "arun", "s", "2014-03-12")]);
        assert_eq!(status_from_candidates(&exact), RowStatus::Matched);
        let likely = match_people(&values, &[person("y", "Arunn", "S", "2014-03-12")]);
        assert_eq!(status_from_candidates(&likely), RowStatus::Duplicate);
        assert_eq!(status_from_candidates(&[]), RowStatus::New);
    }

    #[test]
    fn marks_in_file_duplicates_against_earlier_rows_only() {
        let out = mark_in_file_duplicates(&[
            mk_new(0, |_| {}),
            mk_new(1, |_| {}),
            mk_new(2, |r| r.first_name = "Arunn".into()),
            mk_new(3, |r| {
                r.first_name = "Zed".into();
                r.date_of_birth = "2000-01-01".into();
            }),
        ]);
        assert_eq!(out[0].status, RowStatus::New);
        assert_eq!(out[1].status, RowStatus::Matched);
        assert_eq!(out[1].candidates[0].ref_, CandidateRef::Row { row_index: 0 });
        assert_eq!(out[2].status, RowStatus::Duplicate);
        assert_eq!(out[3].status, RowStatus::New);
        // idempotent
        assert_eq!(statuses(&mark_in_file_duplicates(&out)), statuses(&out));
    }

    #[test]
    fn reconciles_decisions_and_summarises() {
        let rows = mark_in_file_duplicates(&[
            mk_checked(0, |_| {}),
            mk_checked(1, |_| {}),
            mk_checked(2, |r| r.first_name = "Arunn".into()),
            mk_checked(3, |r| r.category = "XX".into()),
        ]);
        let prev = HashMap::from([(2, RowDecision::New)]);
        let d = reconcile_decisions(&rows, &prev);
        assert_eq!(d[&0], RowDecision::New);
        assert_eq!(d[&1], RowDecision::Row { row_index: 0 });
        assert_eq!(d[&2], RowDecision::New);
        assert!(!d.contains_key(&3));
        let s = summarize_import(&rows, &d);
        assert_eq!(s.total, 4);
        assert_eq!(s.create_people, 2);
        assert_eq!(s.link_people, 1);
        assert_eq!(s.errors, 1);
        assert_eq!(s.undecided, 0);
        assert_eq!(summarize_import(&rows, &HashMap::new()).undecided, 3);
    }
}
