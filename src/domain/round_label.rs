//! Port of `roundLabel.ts`.

use super::heats::heat_label;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum RoundLabelParts {
    Single,
    Final,
    Heat { letter: String },
}

/// Structured, locale-free description of a round; heats are numbered by sequence (1 -> A).
/// `stage` is "SINGLE" | "HEAT" | "FINAL" (anything else is treated as single).
pub fn round_label_parts(stage: &str, sequence: i64) -> RoundLabelParts {
    match stage {
        "FINAL" => RoundLabelParts::Final,
        "HEAT" => RoundLabelParts::Heat { letter: heat_label((sequence - 1).max(0) as usize) },
        _ => RoundLabelParts::Single,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn maps_stage_and_sequence() {
        assert_eq!(round_label_parts("SINGLE", 1), RoundLabelParts::Single);
        assert_eq!(round_label_parts("FINAL", 4), RoundLabelParts::Final);
        assert_eq!(round_label_parts("HEAT", 1), RoundLabelParts::Heat { letter: "A".into() });
        assert_eq!(round_label_parts("HEAT", 3), RoundLabelParts::Heat { letter: "C".into() });
        assert_eq!(round_label_parts("HEAT", 27), RoundLabelParts::Heat { letter: "AA".into() });
    }
}
