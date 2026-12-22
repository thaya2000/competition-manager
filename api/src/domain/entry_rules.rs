//! Port of `entryRules.ts`.

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::collections::{HashMap, HashSet};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RoundLike {
    pub sequence: i64,
    pub status: String,
}

/// README 6.3: a competition is "seated" once its first round has left DRAFT.
pub fn is_first_round_seated(rounds: &[RoundLike]) -> bool {
    let mut it = rounds.iter();
    let Some(mut first) = it.next() else { return false };
    for b in it {
        if b.sequence < first.sequence {
            first = b;
        }
    }
    first.status != "DRAFT"
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ParticipationDiff {
    pub added: Vec<String>,
    pub removed: Vec<String>,
    pub kept: Vec<String>,
}

/// Unique values in first-seen order (iteration order of a JS Set).
fn unique(v: &[String]) -> Vec<&String> {
    let mut seen = HashSet::new();
    v.iter().filter(|s| seen.insert(s.as_str())).collect()
}

pub fn diff_competitions(current: &[String], next: &[String]) -> ParticipationDiff {
    let cur: HashSet<&str> = current.iter().map(String::as_str).collect();
    let nxt: HashSet<&str> = next.iter().map(String::as_str).collect();
    let pick = |src: &[String], f: &dyn Fn(&str) -> bool| -> Vec<String> {
        unique(src).into_iter().filter(|c| f(c)).cloned().collect()
    };
    ParticipationDiff {
        added: pick(next, &|c| !cur.contains(c)),
        removed: pick(current, &|c| !nxt.contains(c)),
        kept: pick(next, &|c| cur.contains(c)),
    }
}

/// Competitions touched by the diff whose first round is already seated.
pub fn locked_changes(diff: &ParticipationDiff, seated_by_competition: &HashMap<String, bool>) -> Vec<String> {
    diff.added
        .iter()
        .chain(diff.removed.iter())
        .filter(|c| seated_by_competition.get(*c).copied().unwrap_or(false))
        .cloned()
        .collect()
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MergeEntryLike {
    pub edition_id: String,
}

/// Edition ids where both people already have an entry (a merge must be refused).
pub fn merge_conflicts(keep: &[MergeEntryLike], remove: &[MergeEntryLike]) -> Vec<String> {
    let k: HashSet<&str> = keep.iter().map(|e| e.edition_id.as_str()).collect();
    let mut seen = HashSet::new();
    remove
        .iter()
        .map(|e| e.edition_id.as_str())
        .filter(|id| k.contains(id) && seen.insert(*id))
        .map(String::from)
        .collect()
}

/// JS truthiness of a JSON value.
fn truthy(v: &Value) -> bool {
    match v {
        Value::Null => false,
        Value::Bool(b) => *b,
        Value::Number(n) => n.as_f64().is_some_and(|f| f != 0.0 && !f.is_nan()),
        Value::String(s) => !s.is_empty(),
        Value::Array(_) | Value::Object(_) => true,
    }
}

/// Fields blank on the kept person that the removed person has: used to enrich on merge.
pub fn fill_blanks(keep: &Map<String, Value>, remove: &Map<String, Value>, fields: &[&str]) -> Map<String, Value> {
    let mut out = Map::new();
    for f in fields {
        let blank = match keep.get(*f) {
            None | Some(Value::Null) => true,
            Some(Value::String(s)) => s.is_empty(),
            Some(_) => false,
        };
        if blank {
            if let Some(rv) = remove.get(*f) {
                if truthy(rv) {
                    out.insert((*f).to_string(), rv.clone());
                }
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn rl(sequence: i64, status: &str) -> RoundLike {
        RoundLike { sequence, status: status.into() }
    }
    fn sv(v: &[&str]) -> Vec<String> {
        v.iter().map(|s| s.to_string()).collect()
    }
    fn me(id: &str) -> MergeEntryLike {
        MergeEntryLike { edition_id: id.into() }
    }

    #[test]
    fn first_round_false_with_no_rounds_or_draft_first() {
        assert!(!is_first_round_seated(&[]));
        assert!(!is_first_round_seated(&[rl(1, "DRAFT"), rl(2, "SEATED")]));
    }
    #[test]
    fn first_round_true_once_seated_or_beyond() {
        assert!(is_first_round_seated(&[rl(2, "DRAFT"), rl(1, "SEATED")]));
        assert!(is_first_round_seated(&[rl(1, "LOCKED")]));
    }
    #[test]
    fn diffs_and_flags_seated_competitions() {
        let d = diff_competitions(&sv(&["a", "b"]), &sv(&["b", "c"]));
        assert_eq!(d, ParticipationDiff { added: sv(&["c"]), removed: sv(&["a"]), kept: sv(&["b"]) });
        let seated: HashMap<String, bool> =
            [("a", true), ("b", true), ("c", false)].iter().map(|(k, v)| (k.to_string(), *v)).collect();
        assert_eq!(locked_changes(&d, &seated), sv(&["a"]));
        assert_eq!(locked_changes(&d, &HashMap::new()), Vec::<String>::new());
    }
    #[test]
    fn merge_conflicts_returns_shared_editions() {
        assert_eq!(merge_conflicts(&[me("1"), me("2")], &[me("2"), me("3")]), sv(&["2"]));
        assert_eq!(merge_conflicts(&[me("1")], &[me("2")]), Vec::<String>::new());
    }
    #[test]
    fn fill_blanks_only_fills_blank_fields() {
        let keep = json!({"phone": "", "email": "x"});
        let remove = json!({"phone": "9", "email": "y"});
        let out = fill_blanks(keep.as_object().unwrap(), remove.as_object().unwrap(), &["phone", "email"]);
        assert_eq!(Value::Object(out), json!({"phone": "9"}));
    }
}
