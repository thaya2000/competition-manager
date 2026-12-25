//! Port of `grade.ts`.

/// Canonical grade values stored on Entry.grade, in school order.
pub const GRADE_OPTIONS: [&str; 16] = [
    "Pre-KG", "LKG", "UKG", "Grade 1", "Grade 2", "Grade 3", "Grade 4", "Grade 5", "Grade 6", "Grade 7", "Grade 8", "Grade 9", "Grade 10", "Grade 11", "Grade 12", "Grade 13",
];

fn is_js_space(c: char) -> bool {
    c != '\u{85}' && (c.is_whitespace() || c == '\u{FEFF}')
}

/// Last year's grade + 1 when it is a recognisable grade; None when it is free text.
pub fn suggest_next_grade(last: Option<&str>) -> Option<String> {
    let g = last.unwrap_or("").trim_matches(is_js_space);
    if g.is_empty() {
        return None;
    }
    let upper = g.to_uppercase();
    if upper == "PRE-KG" {
        return Some("LKG".into());
    }
    if upper == "LKG" {
        return Some("UKG".into());
    }
    if upper == "UKG" {
        return Some("Grade 1".into());
    }
    // /^(?:grade\s*)?(\d{1,2})$/i
    let mut rest = g;
    if rest.len() >= 5 && rest.is_char_boundary(5) && rest[..5].eq_ignore_ascii_case("grade") {
        rest = rest[5..].trim_start_matches(is_js_space);
    }
    if rest.is_empty() || rest.len() > 2 || !rest.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    let n: u32 = rest.parse().ok()?;
    Some(format!("Grade {}", n + 1))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn steps_through_pre_school() {
        assert_eq!(suggest_next_grade(Some("LKG")).as_deref(), Some("UKG"));
        assert_eq!(suggest_next_grade(Some("ukg")).as_deref(), Some("Grade 1"));
    }

    #[test]
    fn adds_one_to_numeric_grades() {
        assert_eq!(suggest_next_grade(Some("Grade 3")).as_deref(), Some("Grade 4"));
        assert_eq!(suggest_next_grade(Some("7")).as_deref(), Some("Grade 8"));
        assert_eq!(suggest_next_grade(Some("grade10")).as_deref(), Some("Grade 11"));
    }

    #[test]
    fn returns_none_for_free_text_or_empty() {
        assert_eq!(suggest_next_grade(Some("Year Six")), None);
        assert_eq!(suggest_next_grade(Some("")), None);
        assert_eq!(suggest_next_grade(None), None);
        assert_eq!(suggest_next_grade(Some("123")), None);
    }
}
