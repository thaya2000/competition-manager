//! Role/action matrix, identical to src/lib/auth/permissions.ts of the Next.js app.
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, sqlx::Type)]
#[sqlx(type_name = "Role", rename_all = "SCREAMING_SNAKE_CASE")]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum Role {
    Admin,
    Organizer,
    DataEntry,
}

#[allow(dead_code)] // variants are used by the endpoints that get protected later
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Action {
    UsersManage,
    SetupManage,
    RegistrationWrite,
    PlanningManage,
    JudgesManage,
    MarksEnter,
    MarksheetSubmit,
    MarksheetUnlock,
    AdvancementConfirm,
    WinnersApprove,
    CertificatesManage,
    AuditRead,
    DashboardView,
}

use Role::{Admin as A, DataEntry as D, Organizer as O};

/// Roles allowed per action.
fn allowed(action: Action) -> &'static [Role] {
    match action {
        Action::UsersManage => &[A],
        Action::SetupManage => &[A, O],
        Action::RegistrationWrite => &[A, O, D],
        Action::PlanningManage => &[A, O],
        Action::JudgesManage => &[A, O],
        Action::MarksEnter => &[A, O, D],
        Action::MarksheetSubmit => &[A, O, D],
        Action::MarksheetUnlock => &[A],
        Action::AdvancementConfirm => &[A, O],
        // owner rule 2026-12-20: organizers may approve too
        Action::WinnersApprove => &[A, O],
        Action::CertificatesManage => &[A, O],
        Action::AuditRead => &[A, O],
        Action::DashboardView => &[A, O, D],
    }
}

pub fn can(role: Role, action: Action) -> bool {
    allowed(action).contains(&role)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn matrix_matches_typescript() {
        use Action::*;
        // (action, admin, organizer, data_entry)
        let m = [
            (UsersManage, true, false, false),
            (SetupManage, true, true, false),
            (RegistrationWrite, true, true, true),
            (PlanningManage, true, true, false),
            (JudgesManage, true, true, false),
            (MarksEnter, true, true, true),
            (MarksheetSubmit, true, true, true),
            (MarksheetUnlock, true, false, false),
            (AdvancementConfirm, true, true, false),
            (WinnersApprove, true, true, false),
            (CertificatesManage, true, true, false),
            (AuditRead, true, true, false),
            (DashboardView, true, true, true),
        ];
        assert_eq!(m.len(), 13);
        for (a, ad, or, de) in m {
            assert_eq!(can(Role::Admin, a), ad, "{a:?} admin");
            assert_eq!(can(Role::Organizer, a), or, "{a:?} organizer");
            assert_eq!(can(Role::DataEntry, a), de, "{a:?} data_entry");
        }
    }

    #[test]
    fn role_serde_strings() {
        assert_eq!(serde_json::to_string(&Role::DataEntry).unwrap(), "\"DATA_ENTRY\"");
        assert_eq!(serde_json::from_str::<Role>("\"ORGANIZER\"").unwrap(), Role::Organizer);
    }
}
