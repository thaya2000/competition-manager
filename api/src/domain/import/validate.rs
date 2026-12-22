//! Port of `import/validate.ts`: validate and normalise one raw import row.

use super::dates::{parse_date, today_iso_now, DateParse};
use super::resolve::{resolve_category, resolve_competitions, split_competitions, CategoryRef, CompetitionRef};
use super::types::{ImportField, IssueCode, NormalizedRow, RawRow, RowIssue};

#[derive(Debug, Clone, Default)]
pub struct ValidationContext {
    pub categories: Vec<CategoryRef>,
    pub competitions: Vec<CompetitionRef>,
    /// ISO date used for the "born in the future" check; None means the current UTC date.
    pub today: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ValidationResult {
    pub values: Option<NormalizedRow>,
    pub issues: Vec<RowIssue>,
}

fn clean(s: &str) -> String {
    s.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// `/^[+\d\s().-]+$/` then 9..=15 ASCII digits.
pub fn validate_phone(p: &str) -> bool {
    if p.is_empty() || !p.chars().all(|c| c.is_ascii_digit() || c.is_whitespace() || matches!(c, '+' | '(' | ')' | '.' | '-')) {
        return false;
    }
    let digits = p.chars().filter(char::is_ascii_digit).count();
    (9..=15).contains(&digits)
}

/// `/^[^\s@]+@[^\s@]+\.[^\s@]+$/`
fn valid_email(e: &str) -> bool {
    if e.chars().any(char::is_whitespace) {
        return false;
    }
    let Some((local, domain)) = e.split_once('@') else { return false };
    if local.is_empty() || domain.contains('@') {
        return false;
    }
    let d: Vec<char> = domain.chars().collect();
    d.len() >= 3 && d[1..d.len() - 1].contains(&'.')
}

fn issue(field: ImportField, code: IssueCode, value: Option<String>) -> RowIssue {
    RowIssue { field, code, value }
}

pub fn validate_row(raw: &RawRow, ctx: &ValidationContext) -> ValidationResult {
    let mut issues: Vec<RowIssue> = Vec::new();
    let first_name = clean(&raw.first_name);
    let last_name = clean(&raw.last_name);
    if first_name.is_empty() {
        issues.push(issue(ImportField::FirstName, IssueCode::Required, None));
    }
    if last_name.is_empty() {
        issues.push(issue(ImportField::LastName, IssueCode::Required, None));
    }

    let mut date_of_birth = String::new();
    if raw.date_of_birth.trim().is_empty() {
        issues.push(issue(ImportField::DateOfBirth, IssueCode::Required, None));
    } else {
        match parse_date(&raw.date_of_birth) {
            DateParse::Failed => issues.push(issue(ImportField::DateOfBirth, IssueCode::InvalidDate, Some(raw.date_of_birth.clone()))),
            DateParse::Ok { iso } => {
                let today = ctx.today.clone().unwrap_or_else(today_iso_now);
                if iso > today {
                    issues.push(issue(ImportField::DateOfBirth, IssueCode::FutureDate, Some(raw.date_of_birth.clone())));
                } else {
                    date_of_birth = iso;
                }
            }
        }
    }

    let school = clean(&raw.school);
    let grade = clean(&raw.grade);
    if school.is_empty() {
        issues.push(issue(ImportField::School, IssueCode::Required, None));
    }
    if grade.is_empty() {
        issues.push(issue(ImportField::Grade, IssueCode::Required, None));
    }

    let mut category: Option<&CategoryRef> = None;
    if raw.category.trim().is_empty() {
        issues.push(issue(ImportField::Category, IssueCode::Required, None));
    } else {
        category = resolve_category(&raw.category, &ctx.categories);
        if category.is_none() {
            issues.push(issue(ImportField::Category, IssueCode::UnknownCategory, Some(raw.category.trim().to_string())));
        }
    }

    let mut competition_ids: Vec<String> = Vec::new();
    if split_competitions(&raw.competitions).is_empty() {
        issues.push(issue(ImportField::Competitions, IssueCode::Required, None));
    } else if let Some(cat) = category {
        let r = resolve_competitions(&raw.competitions, &cat.id, &ctx.competitions);
        competition_ids = r.ids;
        for u in r.unknown {
            issues.push(issue(ImportField::Competitions, IssueCode::UnknownCompetition, Some(u)));
        }
    }

    let phone = raw.phone.trim().to_string();
    if !phone.is_empty() && !validate_phone(&phone) {
        issues.push(issue(ImportField::Phone, IssueCode::InvalidPhone, Some(phone.clone())));
    }
    let guardian_phone = raw.guardian_phone.trim().to_string();
    if !guardian_phone.is_empty() && !validate_phone(&guardian_phone) {
        issues.push(issue(ImportField::GuardianPhone, IssueCode::InvalidPhone, Some(guardian_phone.clone())));
    }
    let email = raw.email.trim().to_string();
    if !email.is_empty() && !valid_email(&email) {
        issues.push(issue(ImportField::Email, IssueCode::InvalidEmail, Some(email.clone())));
    }

    let Some(category) = category else { return ValidationResult { values: None, issues } };
    if !issues.is_empty() {
        return ValidationResult { values: None, issues };
    }
    ValidationResult {
        values: Some(NormalizedRow {
            first_name,
            last_name,
            first_name_ta: clean(&raw.first_name_ta),
            last_name_ta: clean(&raw.last_name_ta),
            date_of_birth,
            school,
            grade,
            category_id: category.id.clone(),
            category_code: category.code.clone(),
            competition_ids,
            phone,
            guardian_name: clean(&raw.guardian_name),
            guardian_phone,
            email,
            address: clean(&raw.address),
        }),
        issues,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::import::resolve::test_fixtures::{categories, competitions};

    fn ctx() -> ValidationContext {
        ValidationContext { categories: categories(), competitions: competitions(), today: Some("2026-06-01".into()) }
    }
    fn raw(f: impl FnOnce(&mut RawRow)) -> RawRow {
        let mut r = RawRow {
            first_name: "Arun".into(),
            last_name: "S".into(),
            school: "Hindu College".into(),
            grade: "Grade 6".into(),
            date_of_birth: "2014-03-12".into(),
            category: "JR".into(),
            competitions: "SPEECH".into(),
            ..Default::default()
        };
        f(&mut r);
        r
    }

    #[test]
    fn accepts_a_good_row_and_normalises_it() {
        let r = validate_row(&raw(|r| {
            r.first_name = "  Arun ".into();
            r.phone = "077 123 4567".into();
        }), &ctx());
        assert!(r.issues.is_empty());
        let v = r.values.unwrap();
        assert_eq!(v.first_name, "Arun");
        assert_eq!(v.category_id, "c1");
        assert_eq!(v.competition_ids, vec!["p1".to_string()]);
        assert_eq!(v.date_of_birth, "2014-03-12");
    }
    #[test]
    fn reports_each_problem_against_its_field() {
        let r = validate_row(&raw(|r| {
            r.first_name = "".into();
            r.date_of_birth = "2014-02-30".into();
            r.category = "XX".into();
            r.phone = "not-a-phone".into();
        }), &ctx());
        let codes: Vec<(ImportField, IssueCode)> = r.issues.iter().map(|i| (i.field, i.code)).collect();
        for want in [
            (ImportField::FirstName, IssueCode::Required),
            (ImportField::DateOfBirth, IssueCode::InvalidDate),
            (ImportField::Category, IssueCode::UnknownCategory),
            (ImportField::Phone, IssueCode::InvalidPhone),
        ] {
            assert!(codes.contains(&want), "missing {want:?}");
        }
        assert!(r.values.is_none());
    }
    #[test]
    fn flags_future_dates_missing_and_unknown_competitions() {
        assert_eq!(validate_row(&raw(|r| r.date_of_birth = "2031-01-01".into()), &ctx()).issues[0].code, IssueCode::FutureDate);
        assert_eq!(validate_row(&raw(|r| r.competitions = "".into()), &ctx()).issues[0].code, IssueCode::Required);
        let i = &validate_row(&raw(|r| r.competitions = "JUGGLING".into()), &ctx()).issues[0];
        assert_eq!(i.code, IssueCode::UnknownCompetition);
        assert_eq!(i.value.as_deref(), Some("JUGGLING"));
    }
    #[test]
    fn phone_and_email_helpers() {
        assert!(validate_phone("+94 77-123 4567"));
        assert!(!validate_phone("12345678"));
        assert!(!validate_phone("abc"));
        assert!(valid_email("a@b.co"));
        assert!(!valid_email("a@b"));
        assert!(!valid_email("a@.b"));
        assert!(!valid_email("a b@c.d"));
    }
}
