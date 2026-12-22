//! Port of `editionStatus.ts`.

pub const EDITION_FLOW: [&str; 6] = ["DRAFT", "REGISTRATION", "PLANNING", "COMPETING", "RESULTS", "ARCHIVED"];

/// Moves one step forward or back; archiving is only allowed from RESULTS.
pub fn allowed_transitions(status: &str) -> Vec<&'static str> {
    let Some(i) = EDITION_FLOW.iter().position(|s| *s == status) else {
        return Vec::new();
    };
    let mut out = Vec::new();
    if i > 0 {
        out.push(EDITION_FLOW[i - 1]);
    }
    if i < EDITION_FLOW.len() - 1 {
        out.push(EDITION_FLOW[i + 1]);
    }
    out
}

pub fn can_transition(from: &str, to: &str) -> bool {
    allowed_transitions(from).contains(&to)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn allows_adjacent_steps_only() {
        assert_eq!(allowed_transitions("DRAFT"), vec!["REGISTRATION"]);
        assert_eq!(allowed_transitions("PLANNING"), vec!["REGISTRATION", "COMPETING"]);
        assert!(!can_transition("DRAFT", "COMPETING"));
        assert!(can_transition("RESULTS", "ARCHIVED"));
        assert_eq!(allowed_transitions("ARCHIVED"), vec!["RESULTS"]);
        assert!(allowed_transitions("NOPE").is_empty());
    }
}
