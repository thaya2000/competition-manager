//! Port of `advancement.ts`: top-N per heat advancement with ties at the cut-off all advancing.
use serde::{Deserialize, Serialize};

use super::ranking::desc_cmp4;
use super::scoring::cmp4;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct AdvEntry {
    pub id: String,
    pub score: Option<f64>,
    pub present: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AdvHeat {
    pub heat: String,
    pub entries: Vec<AdvEntry>,
    /// overrides the default advance count for this heat
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub advance_count: Option<i64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Advancer {
    pub heat: String,
    pub id: String,
    pub score: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AdvanceNotice {
    pub heat: String,
    /// configured advance count
    pub advance_count: usize,
    /// actual advancing count
    pub actual: usize,
    /// number advancing beyond advance_count due to a tie at cut-off
    pub extra: usize,
    /// tied cut-off score
    pub score: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct AdvancementResult {
    pub advancing: Vec<Advancer>,
    pub notices: Vec<AdvanceNotice>,
}

pub fn compute_advancement(heats: &[AdvHeat], default_advance: i64) -> AdvancementResult {
    let mut advancing = Vec::new();
    let mut notices = Vec::new();
    for h in heats {
        let n = h.advance_count.unwrap_or(default_advance);
        if n <= 0 {
            continue;
        }
        let n = n as usize;
        let mut eligible: Vec<(usize, &AdvEntry, f64)> = h
            .entries
            .iter()
            .enumerate()
            .filter(|(_, e)| e.present)
            .filter_map(|(idx, e)| e.score.map(|s| (idx, e, s)))
            .collect();
        eligible.sort_by(|a, b| desc_cmp4(a.2, b.2).then(a.0.cmp(&b.0)));
        if eligible.is_empty() {
            continue;
        }
        let chosen: Vec<&(usize, &AdvEntry, f64)> = if eligible.len() > n {
            let cutoff = eligible[n - 1].2;
            eligible.iter().filter(|e| cmp4(e.2, cutoff) >= 0.0).collect()
        } else {
            eligible.iter().collect()
        };
        for (_, e, s) in &chosen {
            advancing.push(Advancer { heat: h.heat.clone(), id: e.id.clone(), score: *s });
        }
        if chosen.len() > n {
            notices.push(AdvanceNotice {
                heat: h.heat.clone(),
                advance_count: n,
                actual: chosen.len(),
                extra: chosen.len() - n,
                score: eligible[n - 1].2,
            });
        }
    }
    AdvancementResult { advancing, notices }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn heat(name: &str, scores: &[Option<f64>], absent: &[usize], advance_count: Option<i64>) -> AdvHeat {
        AdvHeat {
            heat: name.to_string(),
            advance_count,
            entries: scores
                .iter()
                .enumerate()
                .map(|(i, s)| AdvEntry { id: format!("{name}{i}"), score: *s, present: !absent.contains(&i) })
                .collect(),
        }
    }
    fn nums(v: &[f64]) -> Vec<Option<f64>> {
        v.iter().map(|x| Some(*x)).collect()
    }
    fn ids(r: &AdvancementResult) -> Vec<&str> {
        r.advancing.iter().map(|a| a.id.as_str()).collect()
    }

    #[test]
    fn top_n_per_heat() {
        let r = compute_advancement(
            &[heat("A", &nums(&[70.0, 90.0, 80.0, 60.0]), &[], None), heat("B", &nums(&[50.0, 55.0, 99.0]), &[], None)],
            2,
        );
        assert_eq!(ids(&r), ["A1", "A2", "B2", "B1"]);
        assert_eq!(r.notices, vec![]);
    }

    #[test]
    fn ties_at_cutoff_all_advance_and_produce_notice() {
        let r = compute_advancement(&[heat("B", &nums(&[90.0, 71.3333, 71.3333, 71.3333, 60.0]), &[], None)], 3);
        assert_eq!(ids(&r), ["B0", "B1", "B2", "B3"]);
        assert_eq!(
            r.notices,
            vec![AdvanceNotice { heat: "B".into(), advance_count: 3, actual: 4, extra: 1, score: 71.3333 }]
        );
    }

    #[test]
    fn tie_straddling_cutoff_with_many_tied() {
        let r = compute_advancement(&[heat("A", &nums(&[80.0, 80.0, 80.0, 80.0]), &[], None)], 1);
        assert_eq!(r.advancing.len(), 4);
        let n = &r.notices[0];
        assert_eq!((n.extra, n.actual, n.advance_count, n.score), (3, 4, 1, 80.0));
    }

    #[test]
    fn tie_above_cutoff_does_not_matter() {
        let r = compute_advancement(&[heat("A", &nums(&[90.0, 90.0, 80.0]), &[], None)], 2);
        assert_eq!(ids(&r), ["A0", "A1"]);
        assert_eq!(r.notices, vec![]);
    }

    #[test]
    fn absentees_and_unscored_never_advance() {
        let r = compute_advancement(&[heat("A", &[Some(99.0), Some(80.0), Some(70.0), None], &[0], None)], 2);
        assert_eq!(ids(&r), ["A1", "A2"]);
    }

    #[test]
    fn fewer_participants_than_n_all_present_advance_no_notice() {
        let r = compute_advancement(&[heat("A", &nums(&[50.0, 60.0]), &[], None)], 5);
        assert_eq!(r.advancing.len(), 2);
        assert_eq!(r.notices, vec![]);
        assert_eq!(compute_advancement(&[heat("E", &[], &[], None)], 3).advancing, vec![]);
    }

    #[test]
    fn per_heat_override() {
        let r = compute_advancement(
            &[heat("A", &nums(&[3.0, 2.0, 1.0]), &[], Some(1)), heat("B", &nums(&[3.0, 2.0, 1.0]), &[], None)],
            2,
        );
        assert_eq!(ids(&r), ["A0", "B0", "B1"]);
    }

    #[test]
    fn returns_score_and_heat_on_advancers_n_le_0_advances_none() {
        let r = compute_advancement(&[heat("A", &nums(&[5.0]), &[], None)], 1);
        assert_eq!(r.advancing[0], Advancer { heat: "A".into(), id: "A0".into(), score: 5.0 });
        assert_eq!(compute_advancement(&[heat("A", &nums(&[5.0]), &[], None)], 0).advancing, vec![]);
    }

    #[test]
    fn float_noise_does_not_break_ties() {
        let r = compute_advancement(&[heat("A", &nums(&[0.3, 0.1 + 0.2, 0.1]), &[], None)], 1);
        assert_eq!(r.advancing.len(), 2);
    }
}
