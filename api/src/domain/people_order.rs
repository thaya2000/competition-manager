//! ORDER BY for the People list. Only fixed strings come out, so user input never reaches the SQL.

const NAME: &str = r#"p."lastNameNorm" ASC, p."firstNameNorm" ASC, p.id ASC"#;

/// Latest school first by edition year; shared with the list so sorting matches what is shown.
pub const LAST_SCHOOL: &str = r#"(SELECT e.school FROM "Entry" e JOIN "Edition" ed ON ed.id = e."editionId" WHERE e."personId" = p.id ORDER BY ed.year DESC, e.id LIMIT 1)"#;
const YEARS: &str = r#"(SELECT count(DISTINCT e."editionId") FROM "Entry" e WHERE e."personId" = p.id AND e.status::text = 'REGISTERED')"#;

/// Unknown `sort` falls back to name; blanks always go last; name breaks ties.
pub fn order_by(sort: &str, desc: bool) -> String {
    let dir = if desc { "DESC" } else { "ASC" };
    let key = match sort {
        "personCode" => r#"p."personCode""#,
        "dob" => r#"p."dateOfBirth""#,
        "phone" => "nullif(p.phone, '')",
        "lastSchool" => LAST_SCHOOL,
        "years" => YEARS,
        _ => return format!(r#"p."lastNameNorm" {dir}, p."firstNameNorm" {dir}, p.id ASC"#),
    };
    format!("{key} {dir} NULLS LAST, {NAME}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn name_is_the_default() {
        assert_eq!(order_by("", false), NAME);
        assert_eq!(order_by("1; DROP TABLE x", false), NAME);
    }

    #[test]
    fn direction_applies_and_blanks_stay_last() {
        assert!(order_by("dob", true).starts_with(r#"p."dateOfBirth" DESC NULLS LAST, p."lastNameNorm""#));
        assert!(order_by("name", true).starts_with(r#"p."lastNameNorm" DESC"#));
    }
}
