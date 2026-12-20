//! Port of `ranking.ts`: competition ranking with STANDARD / DENSE tie handling at 4dp.
use std::cmp::Ordering;

use serde::{Deserialize, Serialize};

use super::scoring::cmp4;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum RankingMode {
    #[default]
    Standard,
    Dense,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RankInput {
    pub id: String,
    pub score: Option<f64>,
    pub present: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Ranked {
    pub id: String,
    pub score: Option<f64>,
    /// None when unranked (absent or no score)
    pub place: Option<u32>,
}

/// Descending by 4dp score; NaN comparisons fall through (like `NaN || a.idx - b.idx`).
pub(crate) fn desc_cmp4(a: f64, b: f64) -> Ordering {
    cmp4(b, a).partial_cmp(&0.0).unwrap_or(Ordering::Equal)
}

pub fn rank(items: &[RankInput], mode: RankingMode) -> Vec<Ranked> {
    let mut sorted: Vec<(usize, &RankInput, f64)> = items
        .iter()
        .enumerate()
        .filter(|(_, i)| i.present)
        .filter_map(|(idx, i)| i.score.map(|s| (idx, i, s)))
        .collect();
    sorted.sort_by(|a, b| desc_cmp4(a.2, b.2).then(a.0.cmp(&b.0)));

    let mut out = Vec::with_capacity(items.len());
    let mut place = 0u32;
    let mut dense = 0u32;
    for (i, (_, item, score)) in sorted.iter().enumerate() {
        if i == 0 || cmp4(*score, sorted[i - 1].2) != 0.0 {
            dense += 1;
            place = if mode == RankingMode::Standard { i as u32 + 1 } else { dense };
        }
        out.push(Ranked { id: item.id.clone(), score: Some(*score), place: Some(place) });
    }
    for u in items.iter().filter(|i| !(i.present && i.score.is_some())) {
        out.push(Ranked { id: u.id.clone(), score: u.score, place: None });
    }
    out
}

/// Everyone with place <= winner_places (ties may yield more winners).
pub fn winners(ranked: &[Ranked], winner_places: u32) -> Vec<Ranked> {
    ranked
        .iter()
        .filter(|r| matches!(r.place, Some(p) if p <= winner_places))
        .cloned()
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use RankingMode::{Dense, Standard};

    fn mk(scores: &[Option<f64>], absent: &[usize]) -> Vec<RankInput> {
        scores
            .iter()
            .enumerate()
            .map(|(i, s)| RankInput { id: format!("p{i}"), score: *s, present: !absent.contains(&i) })
            .collect()
    }
    fn nums(v: &[f64]) -> Vec<Option<f64>> {
        v.iter().map(|x| Some(*x)).collect()
    }
    fn places(r: &[Ranked]) -> Vec<Option<u32>> {
        r.iter().map(|x| x.place).collect()
    }
    fn pl(v: &[u32]) -> Vec<Option<u32>> {
        v.iter().map(|x| Some(*x)).collect()
    }

    #[test]
    fn no_ties() {
        let r = rank(&mk(&nums(&[70.0, 90.0, 80.0]), &[]), Standard);
        assert_eq!(r.iter().map(|x| x.id.as_str()).collect::<Vec<_>>(), ["p1", "p2", "p0"]);
        assert_eq!(places(&r), pl(&[1, 2, 3]));
    }

    #[test]
    fn two_way_tie_standard_vs_dense() {
        let items = mk(&nums(&[90.0, 90.0, 80.0, 70.0]), &[]);
        assert_eq!(places(&rank(&items, Standard)), pl(&[1, 1, 3, 4]));
        assert_eq!(places(&rank(&items, Dense)), pl(&[1, 1, 2, 3]));
    }

    #[test]
    fn three_way_tie() {
        let items = mk(&nums(&[80.0, 90.0, 80.0, 80.0, 70.0]), &[]);
        assert_eq!(places(&rank(&items, Standard)), pl(&[1, 2, 2, 2, 5]));
        assert_eq!(places(&rank(&items, Dense)), pl(&[1, 2, 2, 2, 3]));
    }

    #[test]
    fn all_equal() {
        let items = mk(&nums(&[50.0, 50.0, 50.0]), &[]);
        assert_eq!(places(&rank(&items, Standard)), pl(&[1, 1, 1]));
        assert_eq!(places(&rank(&items, Dense)), pl(&[1, 1, 1]));
    }

    #[test]
    fn defaults_to_standard() {
        assert_eq!(
            places(&rank(&mk(&nums(&[9.0, 9.0, 8.0]), &[]), RankingMode::default())),
            pl(&[1, 1, 3])
        );
    }

    #[test]
    fn absentees_and_null_scores_are_unranked_listed_last() {
        let r = rank(&mk(&[Some(60.0), Some(99.0), None, Some(80.0)], &[1]), Standard);
        let got: Vec<(&str, Option<u32>)> = r.iter().map(|x| (x.id.as_str(), x.place)).collect();
        assert_eq!(got, vec![("p3", Some(1)), ("p0", Some(2)), ("p1", None), ("p2", None)]);
    }

    #[test]
    fn compares_at_4dp_float_noise_ties() {
        assert_eq!(places(&rank(&mk(&nums(&[0.1 + 0.2, 0.3]), &[]), Standard)), pl(&[1, 1]));
        assert_eq!(places(&rank(&mk(&nums(&[71.3333, 71.3334]), &[]), Standard)), pl(&[1, 2]));
    }

    #[test]
    fn empty() {
        assert_eq!(rank(&[], Standard), vec![]);
    }

    #[test]
    fn winners_take_place_le_winner_places_including_ties() {
        let r = rank(&mk(&nums(&[90.0, 90.0, 90.0, 80.0, 70.0]), &[]), Standard);
        assert_eq!(winners(&r, 3).len(), 3);
        let r2 = rank(&mk(&nums(&[100.0, 90.0, 90.0, 80.0]), &[]), Standard);
        assert_eq!(winners(&r2, 2).len(), 3);
        assert_eq!(winners(&rank(&mk(&nums(&[100.0, 90.0, 80.0, 70.0]), &[]), Standard), 3).len(), 3);
    }

    #[test]
    fn winners_dense_can_produce_more_than_standard() {
        let items = mk(&nums(&[100.0, 100.0, 90.0, 80.0]), &[]);
        assert_eq!(winners(&rank(&items, Standard), 2).len(), 2);
        assert_eq!(winners(&rank(&items, Dense), 2).len(), 3);
    }

    #[test]
    fn winners_exclude_unranked() {
        assert_eq!(winners(&rank(&mk(&nums(&[50.0, 60.0]), &[1]), Standard), 3).len(), 1);
    }
}
