//! Port of `seating.ts`: schedule conflicts, peak room load, seat order.

use super::heats::seeded_shuffle;
use serde::{Deserialize, Serialize};
use std::cmp::Ordering;
use std::collections::{BTreeMap, HashMap};

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SchedRound {
    pub id: String,
    pub room_id: Option<String>,
    /// Start time in epoch ms; None when unscheduled.
    pub start_ms: Option<i64>,
    pub seats: i64,
    /// Round length in ms.
    pub duration_ms: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SchedRoom {
    pub id: String,
    pub capacity: i64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum Conflict {
    #[serde(rename_all = "camelCase")]
    Overlap { with_round_id: String },
    #[serde(rename_all = "camelCase")]
    Capacity { seats: i64, capacity: i64 },
}

/// Half-open intervals [start, start+duration) overlap. Both rounds must be scheduled.
fn overlaps(a: &SchedRound, b: &SchedRound) -> bool {
    let (sa, sb) = (a.start_ms.unwrap_or(0), b.start_ms.unwrap_or(0));
    sa < sb + b.duration_ms && sb < sa + a.duration_ms
}

/// Conflicts per round: same room with overlapping time, or more seats than the room holds.
pub fn detect_conflicts(rounds: &[SchedRound], rooms: &[SchedRoom]) -> BTreeMap<String, Vec<Conflict>> {
    let mut out: BTreeMap<String, Vec<Conflict>> = BTreeMap::new();
    let cap: HashMap<&str, i64> = rooms.iter().map(|r| (r.id.as_str(), r.capacity)).collect();
    // JS truthiness: an empty room id counts as unplaced.
    let placed: Vec<&SchedRound> = rounds
        .iter()
        .filter(|r| r.room_id.as_deref().is_some_and(|s| !s.is_empty()) && r.start_ms.is_some())
        .collect();
    for i in 0..placed.len() {
        let a = placed[i];
        if let Some(&capacity) = cap.get(a.room_id.as_deref().unwrap()) {
            if a.seats > capacity {
                out.entry(a.id.clone()).or_default().push(Conflict::Capacity { seats: a.seats, capacity });
            }
        }
        for b in &placed[i + 1..] {
            if a.room_id == b.room_id && overlaps(a, b) {
                out.entry(a.id.clone()).or_default().push(Conflict::Overlap { with_round_id: b.id.clone() });
                out.entry(b.id.clone()).or_default().push(Conflict::Overlap { with_round_id: a.id.clone() });
            }
        }
    }
    out
}

/// Peak number of participants present at once in a room (sum of overlapping rounds at the busiest start time).
pub fn peak_load(rounds: &[SchedRound], room_id: &str) -> i64 {
    let here: Vec<&SchedRound> =
        rounds.iter().filter(|r| r.room_id.as_deref() == Some(room_id) && r.start_ms.is_some()).collect();
    let mut peak = 0;
    for a in &here {
        let load: i64 = here.iter().filter(|b| overlaps(a, b)).map(|b| b.seats).sum();
        if load > peak {
            peak = load;
        }
    }
    peak
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "UPPERCASE")]
pub enum SeatOrderMode {
    Index,
    Random,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SeatItem {
    pub id: String,
    pub index_number: String,
}

#[derive(PartialEq, Eq, PartialOrd, Ord)]
enum CharClass {
    Space,
    Punct,
    Digit,
    Letter,
}

fn class_of(c: char) -> CharClass {
    if c.is_whitespace() {
        CharClass::Space
    } else if c.is_ascii_digit() {
        CharClass::Digit
    } else if c.is_alphabetic() {
        CharClass::Letter
    } else if c.is_numeric() {
        CharClass::Digit
    } else {
        CharClass::Punct
    }
}

/// Approximation of `Intl.Collator("en", { numeric: true }).compare`: digit runs compare by value,
/// letters compare case-insensitively first (lowercase before uppercase on ties), and
/// whitespace < punctuation < digits < letters.
fn collate_numeric(a: &str, b: &str) -> Ordering {
    let ca: Vec<char> = a.chars().collect();
    let cb: Vec<char> = b.chars().collect();
    let (mut i, mut j) = (0, 0);
    while i < ca.len() && j < cb.len() {
        let (x, y) = (ca[i], cb[j]);
        if x.is_ascii_digit() && y.is_ascii_digit() {
            let si = i;
            while i < ca.len() && ca[i].is_ascii_digit() {
                i += 1;
            }
            let sj = j;
            while j < cb.len() && cb[j].is_ascii_digit() {
                j += 1;
            }
            let na: String = ca[si..i].iter().collect::<String>().trim_start_matches('0').to_string();
            let nb: String = cb[sj..j].iter().collect::<String>().trim_start_matches('0').to_string();
            let o = na.len().cmp(&nb.len()).then_with(|| na.cmp(&nb));
            if o != Ordering::Equal {
                return o;
            }
            continue;
        }
        let o = class_of(x).cmp(&class_of(y)).then_with(|| {
            let (lx, ly) = (x.to_lowercase().collect::<String>(), y.to_lowercase().collect::<String>());
            lx.cmp(&ly)
        });
        if o != Ordering::Equal {
            return o;
        }
        i += 1;
        j += 1;
    }
    let rest = (ca.len() - i).cmp(&(cb.len() - j));
    if rest != Ordering::Equal {
        return rest;
    }
    // tertiary: lowercase before uppercase at the first case difference
    for (x, y) in ca.iter().zip(cb.iter()) {
        if x != y && x.to_lowercase().eq(y.to_lowercase()) {
            return if x.is_lowercase() { Ordering::Less } else { Ordering::Greater };
        }
    }
    Ordering::Equal
}

/// Returns ids in seat order (seat 1 first). RANDOM is reproducible for the same seed (TS default seed = 1).
pub fn generate_seat_order(items: &[SeatItem], mode: SeatOrderMode, seed: i64) -> Vec<String> {
    let mut by_index: Vec<SeatItem> = items.to_vec();
    by_index.sort_by(|a, b| collate_numeric(&a.index_number, &b.index_number));
    let ordered = if mode == SeatOrderMode::Random { seeded_shuffle(&by_index, seed) } else { by_index };
    ordered.into_iter().map(|i| i.id).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    const H: i64 = 3_600_000;

    fn rooms() -> Vec<SchedRoom> {
        vec![SchedRoom { id: "A".into(), capacity: 30 }, SchedRoom { id: "B".into(), capacity: 10 }]
    }
    fn r(id: &str, room: &str, start: Option<i64>, seats: i64) -> SchedRound {
        SchedRound { id: id.into(), room_id: Some(room.into()), start_ms: start, seats, duration_ms: H }
    }
    fn ov(id: &str) -> Conflict {
        Conflict::Overlap { with_round_id: id.into() }
    }

    #[test]
    fn flags_same_room_overlap_on_both_rounds() {
        let res = detect_conflicts(
            &[r("1", "A", Some(0), 5), r("2", "A", Some(H / 2), 5), r("3", "A", Some(H), 5)],
            &rooms(),
        );
        assert_eq!(res.get("1").unwrap(), &vec![ov("2")]);
        assert_eq!(res.get("2").unwrap(), &vec![ov("1"), ov("3")]);
        assert_eq!(res.get("3").unwrap(), &vec![ov("2")]);
    }

    #[test]
    fn touching_intervals_and_different_rooms_are_fine() {
        let res = detect_conflicts(&[r("1", "A", Some(0), 5), r("2", "B", Some(0), 5), r("3", "A", Some(H), 5)], &rooms());
        assert_eq!(res.len(), 0);
    }

    #[test]
    fn flags_over_capacity_and_ignores_unscheduled() {
        let res = detect_conflicts(&[r("1", "B", Some(0), 11), r("2", "B", None, 99)], &rooms());
        assert_eq!(res.get("1").unwrap(), &vec![Conflict::Capacity { seats: 11, capacity: 10 }]);
        assert!(!res.contains_key("2"));
    }

    #[test]
    fn peak_load_sums_simultaneous_rounds() {
        let rs = [r("1", "A", Some(0), 10), r("2", "A", Some(H / 2), 7), r("3", "A", Some(2 * H), 12)];
        assert_eq!(peak_load(&rs, "A"), 17);
    }

    fn items() -> Vec<SeatItem> {
        ["26-JR-0010", "26-JR-0002", "26-JR-0001"]
            .iter()
            .enumerate()
            .map(|(i, n)| SeatItem { id: format!("p{i}"), index_number: n.to_string() })
            .collect()
    }

    #[test]
    fn orders_by_index_numerically() {
        assert_eq!(generate_seat_order(&items(), SeatOrderMode::Index, 1), vec!["p2", "p1", "p0"]);
    }

    #[test]
    fn random_is_reproducible_per_seed_and_a_permutation() {
        let a = generate_seat_order(&items(), SeatOrderMode::Random, 7);
        assert_eq!(generate_seat_order(&items(), SeatOrderMode::Random, 7), a);
        let mut s = a.clone();
        s.sort();
        assert_eq!(s, vec!["p0", "p1", "p2"]);
    }

    #[test]
    fn random_matches_typescript_sequence() {
        // TS: seededShuffle(["p2","p1","p0"], 7) == shuffle of [0,1,2] with seed 7 => [1,2,0]
        assert_eq!(generate_seat_order(&items(), SeatOrderMode::Random, 7), vec!["p1", "p0", "p2"]);
    }

    #[test]
    fn collation_matches_intl_for_common_cases() {
        let mut v = vec!["26-JR-0010", "26-JR-0002", "26-JR-0001", "a", "B", "A", "b", "a1", "a-1", "a 1"];
        v.sort_by(|a, b| collate_numeric(a, b));
        assert_eq!(v, vec!["26-JR-0001", "26-JR-0002", "26-JR-0010", "a", "A", "a 1", "a-1", "a1", "b", "B"]);
    }
}
