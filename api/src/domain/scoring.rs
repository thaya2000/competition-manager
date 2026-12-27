//! Port of `scoring.ts`: 4-decimal score arithmetic, mark validation and sheet completeness.
use std::collections::HashMap;

use serde::{Deserialize, Serialize};

const SCALE: f64 = 10000.0;

/// JS `Math.round`: halves round toward +infinity (unlike `f64::round`).
pub fn js_round(x: f64) -> f64 {
    (x + 0.5).floor()
}

/// Round to 4 decimal places (matches Decimal(8,4)).
pub fn round4(n: f64) -> f64 {
    js_round(n * SCALE) / SCALE
}

/// Compare two numbers at 4dp: negative, 0, positive.
pub fn cmp4(a: f64, b: f64) -> f64 {
    js_round(a * SCALE) - js_round(b * SCALE)
}

pub fn eq4(a: f64, b: f64) -> bool {
    cmp4(a, b) == 0.0
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum MarkError {
    NotANumber,
    Negative,
    AboveMax,
    NotMultipleOfStep,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct MarkValidation {
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub error: Option<MarkError>,
}

fn fail(e: MarkError) -> MarkValidation {
    MarkValidation { ok: false, error: Some(e) }
}

pub fn validate_mark(value: f64, max_marks: f64, step: f64) -> MarkValidation {
    if !value.is_finite() {
        return fail(MarkError::NotANumber);
    }
    let v = js_round(value * SCALE);
    if v < 0.0 {
        return fail(MarkError::Negative);
    }
    if v > js_round(max_marks * SCALE) {
        return fail(MarkError::AboveMax);
    }
    let s = js_round(step * SCALE);
    if s > 0.0 && v % s != 0.0 {
        return fail(MarkError::NotMultipleOfStep);
    }
    MarkValidation { ok: true, error: None }
}

/// Sum of a judge's marks (exact at 4dp).
pub fn judge_total(marks: &[f64]) -> f64 {
    marks.iter().fold(0.0, |acc, m| acc + js_round(m * SCALE)) / SCALE
}

/// Average of submitted judge totals, rounded to 4dp; None when none.
pub fn average_score(totals: &[f64]) -> Option<f64> {
    if totals.is_empty() {
        return None;
    }
    let sum = totals.iter().fold(0.0, |acc, t| acc + js_round(t * SCALE));
    Some(round4(sum / totals.len() as f64 / SCALE))
}

/// Equivalent of JS `Number.prototype.toFixed` (exact ties round up, away from zero).
pub fn to_fixed(x: f64, digits: usize) -> String {
    if !x.is_finite() {
        return if x.is_nan() { "NaN".into() } else if x > 0.0 { "Infinity".into() } else { "-Infinity".into() };
    }
    let p = 10f64.powi(digits as i32);
    let scaled = x.abs() * p;
    if scaled < 1e21 && scaled.fract() == 0.5 {
        let up = (scaled.floor() + 1.0) / p;
        let s = format!("{:.*}", digits, up);
        return if x < 0.0 { format!("-{s}") } else { s };
    }
    format!("{:.*}", digits, x)
}

/// `formatScore(score, digits = 2)`; pass 2 for the default.
pub fn format_score(score: Option<f64>, digits: usize) -> String {
    match score {
        None => String::new(),
        Some(s) => to_fixed(s, digits),
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MissingCell {
    pub participant_id: String,
    pub criterion_id: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SheetCompleteness {
    pub complete: bool,
    pub missing: Vec<MissingCell>,
}

/// Cell id of a judge's total typed without the criteria.
pub const TOTAL: &str = "TOTAL";

/// marks: participantId -> criterionId -> value. Only present participants are required.
pub fn sheet_completeness(
    present_participant_ids: &[String],
    criterion_ids: &[String],
    marks: &HashMap<String, HashMap<String, Option<f64>>>,
) -> SheetCompleteness {
    let mut missing = Vec::new();
    for pid in present_participant_ids {
        // a typed total stands in for every criterion
        if marks.get(pid).and_then(|m| m.get(TOTAL)).copied().flatten().is_some_and(f64::is_finite) {
            continue;
        }
        for cid in criterion_ids {
            let v = marks.get(pid).and_then(|m| m.get(cid)).copied().flatten();
            if !matches!(v, Some(x) if x.is_finite()) {
                missing.push(MissingCell { participant_id: pid.clone(), criterion_id: cid.clone() });
            }
        }
    }
    SheetCompleteness { complete: missing.is_empty(), missing }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_typed_total_completes_a_row() {
        let marks = HashMap::from([("a".to_string(), HashMap::from([(TOTAL.to_string(), Some(80.0))]))]);
        assert!(sheet_completeness(&["a".into()], &["c1".into(), "c2".into()], &marks).complete);
    }

    #[test]
    fn validate_mark_accepts_in_range_multiples_of_step() {
        assert!(validate_mark(0.0, 40.0, 0.5).ok);
        assert!(validate_mark(40.0, 40.0, 0.5).ok);
        assert!(validate_mark(12.5, 40.0, 0.5).ok);
        assert!(validate_mark(0.3, 40.0, 0.1).ok); // float-safe
        assert!(validate_mark(0.7, 40.0, 0.1).ok);
    }

    #[test]
    fn validate_mark_rejects_problems() {
        assert_eq!(validate_mark(-1.0, 40.0, 1.0).error, Some(MarkError::Negative));
        assert_eq!(validate_mark(41.0, 40.0, 1.0).error, Some(MarkError::AboveMax));
        assert_eq!(validate_mark(40.0001, 40.0, 0.0001).error, Some(MarkError::AboveMax));
        assert_eq!(validate_mark(12.3, 40.0, 0.5).error, Some(MarkError::NotMultipleOfStep));
        assert_eq!(validate_mark(f64::NAN, 40.0, 1.0).error, Some(MarkError::NotANumber));
        assert_eq!(validate_mark(f64::INFINITY, 40.0, 1.0).error, Some(MarkError::NotANumber));
    }

    #[test]
    fn judge_total_sums_without_float_error() {
        assert_eq!(judge_total(&[0.1, 0.2]), 0.3);
        assert_eq!(judge_total(&[]), 0.0);
        assert_eq!(judge_total(&[10.0, 20.5, 30.0]), 60.5);
    }

    #[test]
    fn average_score_across_1_to_5_judges() {
        assert_eq!(average_score(&[80.0]), Some(80.0));
        assert_eq!(average_score(&[80.0, 70.0]), Some(75.0));
        assert_eq!(average_score(&[70.0, 71.0, 73.0]), Some(71.3333));
        assert_eq!(average_score(&[90.5, 85.25, 88.0, 91.0]), Some(88.6875));
        assert_eq!(average_score(&[1.0, 2.0, 3.0, 4.0, 5.0]), Some(3.0));
    }

    #[test]
    fn average_score_none_with_no_submitted_sheets() {
        assert_eq!(average_score(&[]), None);
    }

    #[test]
    fn four_dp_compare_treats_float_noise_as_equal() {
        assert!(eq4(0.1 + 0.2, 0.3));
        assert!(cmp4(71.3333, 71.3334) < 0.0);
        assert_eq!(round4(2.00005), 2.0001);
    }

    #[test]
    fn js_round_matches_math_round() {
        assert_eq!(js_round(2.5), 3.0);
        assert_eq!(js_round(-2.5), -2.0);
        assert_eq!(js_round(-0.4), 0.0);
    }

    #[test]
    fn formats() {
        assert_eq!(format_score(Some(71.3333), 2), "71.33");
        assert_eq!(format_score(None, 2), "");
        assert_eq!(format_score(Some(0.125), 2), "0.13");
    }

    fn marks() -> HashMap<String, HashMap<String, Option<f64>>> {
        let mk = |v: &[(&str, f64)]| -> HashMap<String, Option<f64>> {
            v.iter().map(|(k, x)| (k.to_string(), Some(*x))).collect()
        };
        let mut m = HashMap::new();
        m.insert("a".to_string(), mk(&[("c1", 5.0), ("c2", 6.0)]));
        m.insert("b".to_string(), mk(&[("c1", 4.0)]));
        m.insert("c".to_string(), mk(&[("c1", 0.0), ("c2", 0.0)]));
        m
    }
    fn s(v: &[&str]) -> Vec<String> {
        v.iter().map(|x| x.to_string()).collect()
    }

    #[test]
    fn sheet_completeness_reports_missing_cells_for_present_only() {
        let r = sheet_completeness(&s(&["a", "b"]), &s(&["c1", "c2"]), &marks());
        assert!(!r.complete);
        assert_eq!(
            r.missing,
            vec![MissingCell { participant_id: "b".into(), criterion_id: "c2".into() }]
        );
    }

    #[test]
    fn sheet_completeness_zero_counts_as_filled() {
        assert!(sheet_completeness(&s(&["c"]), &s(&["c1", "c2"]), &marks()).complete);
    }

    #[test]
    fn sheet_completeness_no_marks_incomplete_absent_ignored() {
        assert_eq!(sheet_completeness(&s(&["z"]), &s(&["c1"]), &marks()).missing.len(), 1);
        assert!(sheet_completeness(&[], &s(&["c1"]), &marks()).complete);
    }

    #[test]
    fn sheet_completeness_null_values_are_missing() {
        let mut m = HashMap::new();
        m.insert("a".to_string(), HashMap::from([("c1".to_string(), None)]));
        assert!(!sheet_completeness(&s(&["a"]), &s(&["c1"]), &m).complete);
    }
}
