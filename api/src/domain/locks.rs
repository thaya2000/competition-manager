//! What may no longer change once an edition is under way.

#[derive(Debug, PartialEq, Eq)]
pub struct SettingsLocks {
    /// Entry number style and when counting restarts.
    pub numbers: bool,
    /// The tie rule: approved winners are stored as placed by it.
    pub tie: bool,
}

pub fn settings_locks(status: &str, has_entries: bool, has_awards: bool) -> SettingsLocks {
    // Moving back to draft does not unlock numbers that have already been handed out.
    SettingsLocks { numbers: status != "DRAFT" || has_entries, tie: has_awards }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn numbers_lock_when_registration_opens_or_an_entry_exists() {
        assert!(!settings_locks("DRAFT", false, false).numbers);
        assert!(settings_locks("REGISTRATION", false, false).numbers);
        assert!(settings_locks("DRAFT", true, false).numbers);
    }

    #[test]
    fn tie_rule_locks_only_with_approved_winners() {
        assert!(!settings_locks("RESULTS", true, false).tie);
        assert!(settings_locks("RESULTS", true, true).tie);
    }
}
