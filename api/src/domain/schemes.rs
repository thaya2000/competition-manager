//! Port of `schemes.ts`: scheme helpers and hand-written equivalents of the zod schemas.
//! Error values are i18n codes under `schemes.errors` (e.g. "nameRequired", "maxInvalid").
use std::collections::HashMap;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::scoring::js_round;

fn cents(n: f64) -> f64 {
    js_round(n * 100.0)
}

fn two_dp(n: f64) -> bool {
    (n * 100.0 - js_round(n * 100.0)).abs() < 1e-6
}

/// Anything with a `maxMarks` value.
pub trait HasMaxMarks {
    fn max_marks(&self) -> f64;
}
impl HasMaxMarks for f64 {
    fn max_marks(&self) -> f64 {
        *self
    }
}
impl HasMaxMarks for Criterion {
    fn max_marks(&self) -> f64 {
        self.max_marks
    }
}

pub fn scheme_total<C: HasMaxMarks>(criteria: &[C]) -> f64 {
    criteria
        .iter()
        .fold(0.0, |a, c| {
            let m = c.max_marks();
            a + cents(if m.is_finite() { m } else { 0.0 })
        })
        / 100.0
}

/// Parsed (validated, trimmed, defaulted) criterion.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Criterion {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub id: Option<String>,
    pub name: String,
    #[serde(default)]
    pub name_ta: String,
    #[serde(default)]
    pub description: String,
    pub max_marks: f64,
    pub step: f64,
}

/// Parsed (validated, trimmed, defaulted) scheme input.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SchemeInput {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub id: Option<String>,
    pub name: String,
    #[serde(default)]
    pub name_ta: String,
    pub criteria: Vec<Criterion>,
    #[serde(default)]
    pub confirm_copy: bool,
}

/// One validation issue: dotted path (e.g. "criteria.0.maxMarks") and message code.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Issue {
    pub path: String,
    pub message: String,
}

/// Flatten issues into { "criteria.0.maxMarks": "maxInvalid", "name": "nameRequired" } (first issue per path wins).
pub fn field_errors(issues: &[Issue]) -> HashMap<String, String> {
    let mut out = HashMap::new();
    for i in issues {
        out.entry(i.path.clone()).or_insert_with(|| i.message.clone());
    }
    out
}

fn is_js_space(c: char) -> bool {
    c != '\u{85}' && (c.is_whitespace() || c == '\u{FEFF}')
}

fn type_name(v: Option<&Value>) -> &'static str {
    match v {
        None => "undefined",
        Some(Value::Null) => "null",
        Some(Value::Bool(_)) => "boolean",
        Some(Value::Number(_)) => "number",
        Some(Value::String(_)) => "string",
        Some(Value::Array(_)) => "array",
        Some(Value::Object(_)) => "object",
    }
}

fn invalid_type(expected: &str, v: Option<&Value>) -> String {
    format!("Invalid input: expected {expected}, received {}", type_name(v))
}

fn push(issues: &mut Vec<Issue>, path: &str, message: &str) {
    issues.push(Issue { path: path.to_string(), message: message.to_string() });
}

fn join(prefix: &str, key: &str) -> String {
    if prefix.is_empty() { key.to_string() } else { format!("{prefix}.{key}") }
}

fn utf16_len(s: &str) -> usize {
    s.encode_utf16().count()
}

/// Trimmed string, `min` (1 -> `min_msg`), `max` -> "tooLong". `default` applies when missing.
fn trimmed_string(
    obj: &serde_json::Map<String, Value>,
    key: &str,
    prefix: &str,
    max: usize,
    min_msg: Option<&str>,
    default_empty: bool,
    issues: &mut Vec<Issue>,
) -> String {
    let path = join(prefix, key);
    match obj.get(key) {
        None if default_empty => String::new(),
        Some(Value::String(s)) => {
            let t = s.trim_matches(is_js_space).to_string();
            if let Some(m) = min_msg {
                if t.is_empty() {
                    push(issues, &path, m);
                }
            }
            if utf16_len(&t) > max {
                push(issues, &path, "tooLong");
            }
            t
        }
        other => {
            issues.push(Issue { path, message: invalid_type("string", other) });
            String::new()
        }
    }
}

/// z.number({message}).gt(0).max(limit).refine(twoDp), all with `msg`.
fn number_field(obj: &serde_json::Map<String, Value>, key: &str, prefix: &str, limit: f64, msg: &str, issues: &mut Vec<Issue>) -> Option<f64> {
    let path = join(prefix, key);
    match obj.get(key).and_then(Value::as_f64) {
        Some(n) if n.is_finite() => {
            if !(n > 0.0) || n > limit || !two_dp(n) {
                push(issues, &path, msg);
            }
            Some(n)
        }
        _ => {
            push(issues, &path, msg);
            None
        }
    }
}

fn parse_criterion_at(v: &Value, prefix: &str, issues: &mut Vec<Issue>) -> Option<Criterion> {
    let Some(obj) = v.as_object() else {
        issues.push(Issue { path: prefix.to_string(), message: invalid_type("object", Some(v)) });
        return None;
    };
    let before = issues.len();
    let id = match obj.get("id") {
        None => None,
        Some(Value::String(s)) => Some(s.clone()),
        other => {
            issues.push(Issue { path: join(prefix, "id"), message: invalid_type("string", other) });
            None
        }
    };
    let name = trimmed_string(obj, "name", prefix, 120, Some("nameRequired"), false, issues);
    let name_ta = trimmed_string(obj, "nameTa", prefix, 120, None, true, issues);
    let description = trimmed_string(obj, "description", prefix, 500, None, true, issues);
    let max_marks = number_field(obj, "maxMarks", prefix, 1000.0, "maxInvalid", issues);
    let step = number_field(obj, "step", prefix, 99.0, "stepInvalid", issues);
    // superRefine: runs when both values are numbers
    if let (Some(m), Some(s)) = (max_marks, step) {
        if s > m {
            push(issues, &join(prefix, "step"), "stepTooBig");
        } else if cents(m) % cents(s) != 0.0 {
            push(issues, &join(prefix, "step"), "stepNotDivisor");
        }
    }
    if issues.len() > before {
        return None;
    }
    Some(Criterion { id, name, name_ta, description, max_marks: max_marks?, step: step? })
}

/// Validate a criterion (zod `criterionSchema.safeParse`). Err = field errors keyed by path.
pub fn parse_criterion(v: &Value) -> Result<Criterion, HashMap<String, String>> {
    let mut issues = Vec::new();
    match parse_criterion_at(v, "", &mut issues) {
        Some(c) if issues.is_empty() => Ok(c),
        _ => Err(field_errors(&issues)),
    }
}

/// Validate a scheme (zod `schemeInputSchema.safeParse`). Err = field errors keyed by path.
pub fn parse_scheme_input(v: &Value) -> Result<SchemeInput, HashMap<String, String>> {
    let mut issues = Vec::new();
    let Some(obj) = v.as_object() else {
        push(&mut issues, "", &invalid_type("object", Some(v)));
        return Err(field_errors(&issues));
    };
    let id = match obj.get("id") {
        None => None,
        Some(Value::String(s)) => {
            if s.is_empty() {
                push(&mut issues, "id", "Too small: expected string to have >=1 characters");
            }
            Some(s.clone())
        }
        other => {
            issues.push(Issue { path: "id".into(), message: invalid_type("string", other) });
            None
        }
    };
    let name = trimmed_string(obj, "name", "", 120, Some("nameRequired"), false, &mut issues);
    let name_ta = trimmed_string(obj, "nameTa", "", 120, None, true, &mut issues);
    let mut criteria = Vec::new();
    match obj.get("criteria") {
        Some(Value::Array(arr)) => {
            if arr.is_empty() {
                push(&mut issues, "criteria", "criteriaRequired");
            }
            if arr.len() > 30 {
                push(&mut issues, "criteria", "tooMany");
            }
            for (i, item) in arr.iter().enumerate() {
                if let Some(c) = parse_criterion_at(item, &format!("criteria.{i}"), &mut issues) {
                    criteria.push(c);
                }
            }
        }
        other => issues.push(Issue { path: "criteria".into(), message: invalid_type("array", other) }),
    }
    let confirm_copy = match obj.get("confirmCopy") {
        None => false,
        Some(Value::Bool(b)) => *b,
        other => {
            issues.push(Issue { path: "confirmCopy".into(), message: invalid_type("boolean", other) });
            false
        }
    };
    if !issues.is_empty() {
        return Err(field_errors(&issues));
    }
    Ok(SchemeInput { id, name, name_ta, criteria, confirm_copy })
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SchemeUsage {
    pub competitions: u32,
    /// Competitions/rounds using this scheme that already have marks or mark sheets.
    pub locked_competitions: u32,
    pub locked_rounds: u32,
}

pub fn is_locked(u: &SchemeUsage) -> bool {
    u.locked_competitions > 0 || u.locked_rounds > 0
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn totals_without_float_drift() {
        assert_eq!(scheme_total(&[0.1, 0.2, 99.7]), 100.0);
    }

    #[test]
    fn accepts_a_valid_criterion() {
        let c = parse_criterion(&json!({ "name": "Content", "maxMarks": 20, "step": 0.5 })).unwrap();
        assert_eq!((c.name.as_str(), c.max_marks, c.step, c.name_ta.as_str()), ("Content", 20.0, 0.5, ""));
    }

    #[test]
    fn rejects_a_step_that_does_not_divide_max() {
        let r = parse_criterion(&json!({ "name": "A", "maxMarks": 10, "step": 3 }));
        assert_eq!(r.unwrap_err().get("step").map(String::as_str), Some("stepNotDivisor"));
        let r = parse_criterion(&json!({ "name": "A", "maxMarks": 2, "step": 3 }));
        assert_eq!(r.unwrap_err().get("step").map(String::as_str), Some("stepTooBig"));
    }

    #[test]
    fn rejects_zero_max_and_empty_name() {
        let e = parse_criterion(&json!({ "name": "", "maxMarks": 0, "step": 1 })).unwrap_err();
        assert_eq!(e.get("name").map(String::as_str), Some("nameRequired"));
        assert_eq!(e.get("maxMarks").map(String::as_str), Some("maxInvalid"));
    }

    #[test]
    fn scheme_input_validates_and_flattens_paths() {
        let e = parse_scheme_input(&json!({ "name": " ", "criteria": [{ "name": "x", "maxMarks": "a", "step": 1 }] }))
            .unwrap_err();
        assert_eq!(e.get("name").map(String::as_str), Some("nameRequired"));
        assert_eq!(e.get("criteria.0.maxMarks").map(String::as_str), Some("maxInvalid"));
        let e = parse_scheme_input(&json!({ "name": "S", "criteria": [] })).unwrap_err();
        assert_eq!(e.get("criteria").map(String::as_str), Some("criteriaRequired"));
        let ok = parse_scheme_input(&json!({ "name": " S ", "criteria": [{ "name": "x", "maxMarks": 10, "step": 1 }] })).unwrap();
        assert_eq!(ok.name, "S");
        assert!(!ok.confirm_copy);
    }

    #[test]
    fn locked_when_any_usage_locked() {
        assert!(!is_locked(&SchemeUsage { competitions: 3, locked_competitions: 0, locked_rounds: 0 }));
        assert!(is_locked(&SchemeUsage { competitions: 3, locked_competitions: 0, locked_rounds: 1 }));
    }
}
