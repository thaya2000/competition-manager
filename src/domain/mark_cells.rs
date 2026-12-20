//! Port of `markCells.ts`: typed mark-cell text -> numbers / validation.
use std::collections::HashMap;

use serde::{Deserialize, Serialize};

use super::scoring::{judge_total, validate_mark, MarkError};

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct MarkCriterionLimits {
    pub id: String,
    pub max: f64,
    pub step: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct MarkCellError {
    pub code: MarkError,
    pub max: f64,
    pub step: f64,
}

fn is_js_space(c: char) -> bool {
    c != '\u{85}' && (c.is_whitespace() || c == '\u{FEFF}')
}

/// JS `Number(string)` (NaN when not a valid numeric literal; empty/whitespace is 0).
pub(crate) fn js_number(s: &str) -> f64 {
    let t = s.trim_matches(is_js_space);
    if t.is_empty() {
        return 0.0;
    }
    match t {
        "Infinity" | "+Infinity" => return f64::INFINITY,
        "-Infinity" => return f64::NEG_INFINITY,
        _ => {}
    }
    let radix = |p: &str, r: u32| -> Option<f64> {
        let body = t.strip_prefix(p)?;
        if body.is_empty() {
            return Some(f64::NAN);
        }
        Some(u128::from_str_radix(body, r).map(|v| v as f64).unwrap_or(f64::NAN))
    };
    for (p, r) in [("0x", 16), ("0X", 16), ("0o", 8), ("0O", 8), ("0b", 2), ("0B", 2)] {
        if let Some(v) = radix(p, r) {
            return v;
        }
    }
    if !t.bytes().all(|b| b.is_ascii_digit() || matches!(b, b'.' | b'e' | b'E' | b'+' | b'-')) {
        return f64::NAN;
    }
    t.parse::<f64>().unwrap_or(f64::NAN)
}

fn decimal_comma(s: &str) -> String {
    s.replacen(',', ".", 1)
}

/// Typed text of one mark cell -> number, or None when empty/unparseable. Accepts a decimal comma.
pub fn parse_mark_text(text: Option<&str>) -> Option<f64> {
    let text = text?;
    let t = text.trim_matches(is_js_space);
    if t.is_empty() {
        return None;
    }
    let n = js_number(&decimal_comma(t));
    n.is_finite().then_some(n)
}

/// Empty is fine (just incomplete); anything else is validated against max and step.
pub fn mark_cell_error(text: &str, c: &MarkCriterionLimits) -> Option<MarkCellError> {
    let s = text.trim_matches(is_js_space);
    if s.is_empty() {
        return None;
    }
    let v = validate_mark(js_number(&decimal_comma(s)), c.max, c.step);
    if v.ok {
        None
    } else {
        v.error.map(|code| MarkCellError { code, max: c.max, step: c.step })
    }
}

/// Judge total of a row of typed cells, ignoring empty and invalid cells.
pub fn row_total_from_text(text: Option<&HashMap<String, String>>, criteria: &[MarkCriterionLimits]) -> f64 {
    let mut vals = Vec::new();
    for c in criteria {
        let Some(raw) = text.and_then(|t| t.get(&c.id)) else { continue };
        if mark_cell_error(raw, c).is_some() {
            continue;
        }
        if let Some(n) = parse_mark_text(Some(raw)) {
            vals.push(n);
        }
    }
    judge_total(&vals)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn crit() -> Vec<MarkCriterionLimits> {
        vec![
            MarkCriterionLimits { id: "a".into(), max: 40.0, step: 0.5 },
            MarkCriterionLimits { id: "b".into(), max: 10.0, step: 1.0 },
        ]
    }
    fn row(v: &[(&str, &str)]) -> HashMap<String, String> {
        v.iter().map(|(k, x)| (k.to_string(), x.to_string())).collect()
    }

    #[test]
    fn parses_text_and_decimal_comma() {
        assert_eq!(parse_mark_text(Some(" 12,5 ")), Some(12.5));
        assert_eq!(parse_mark_text(Some("")), None);
        assert_eq!(parse_mark_text(None), None);
        assert_eq!(parse_mark_text(Some("x")), None);
        assert_eq!(parse_mark_text(Some("inf")), None);
    }

    #[test]
    fn validates_against_max_and_step_empty_is_fine() {
        let c = crit();
        assert_eq!(mark_cell_error("", &c[0]), None);
        assert_eq!(mark_cell_error("41", &c[0]).map(|e| e.code), Some(MarkError::AboveMax));
        assert_eq!(mark_cell_error("1.2", &c[0]).map(|e| e.code), Some(MarkError::NotMultipleOfStep));
        assert_eq!(mark_cell_error("39.5", &c[0]), None);
    }

    #[test]
    fn totals_valid_cells_only() {
        let c = crit();
        assert_eq!(row_total_from_text(Some(&row(&[("a", "30"), ("b", "11")])), &c), 30.0);
        assert_eq!(row_total_from_text(Some(&row(&[("a", "30"), ("b", "7")])), &c), 37.0);
        assert_eq!(row_total_from_text(None, &c), 0.0);
    }
}
