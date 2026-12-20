//! Port of `src/domain/peopleRank.ts`: people search query parsing and scoring.

use super::duplicates::{normalize_name, normalize_phone};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ParsedQuery {
    pub raw: String,
    pub norm: String,
    pub tokens: Vec<String>,
    /// Normalised "P-00042" when the query looks like a person code.
    pub code: Option<String>,
    /// ISO date when the query looks like a date of birth.
    pub dob: Option<String>,
    pub digits: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RankablePerson {
    pub person_code: String,
    pub first_name_norm: String,
    pub last_name_norm: String,
    pub date_of_birth: String,
    pub phone: Option<String>,
    pub guardian_phone: Option<String>,
}

/// Splits `a<sep>b<sep>c` where sep is one of `-`, `/`, `.` and each part is ASCII digits only.
fn split_date_parts(q: &str) -> Option<[&str; 3]> {
    let parts: Vec<&str> = q.split(['-', '/', '.']).collect();
    if parts.len() != 3 || parts.iter().any(|p| p.is_empty() || !p.bytes().all(|b| b.is_ascii_digit())) {
        return None;
    }
    Some([parts[0], parts[1], parts[2]])
}

fn is_valid_ymd(y: u32, m: u32, d: u32) -> bool {
    if !(1..=12).contains(&m) || d < 1 {
        return false;
    }
    let leap = (y % 4 == 0 && y % 100 != 0) || y % 400 == 0;
    let dim = match m {
        2 => if leap { 29 } else { 28 },
        4 | 6 | 9 | 11 => 30,
        _ => 31,
    };
    d <= dim
}

fn parse_dob(q: &str) -> Option<String> {
    let [a, b, c] = split_date_parts(q)?;
    let (y, mo, d) = if a.len() == 4 && (1..=2).contains(&b.len()) && (1..=2).contains(&c.len()) {
        (a, b, c)
    } else if (1..=2).contains(&a.len()) && (1..=2).contains(&b.len()) && c.len() == 4 {
        (c, b, a)
    } else {
        return None;
    };
    if !is_valid_ymd(y.parse().ok()?, mo.parse().ok()?, d.parse().ok()?) {
        return None;
    }
    Some(format!("{y}-{mo:0>2}-{d:0>2}"))
}

/// `/^p[-\s]?(\d{1,6})$/i`
fn parse_code(raw: &str) -> Option<String> {
    let mut chars = raw.chars();
    if !matches!(chars.next(), Some('p' | 'P')) {
        return None;
    }
    let rest = chars.as_str();
    let rest = match rest.chars().next() {
        Some(c) if c == '-' || c.is_whitespace() => &rest[c.len_utf8()..],
        _ => rest,
    };
    if rest.is_empty() || rest.len() > 6 || !rest.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    Some(format!("P-{rest:0>5}"))
}

pub fn parse_query(input: &str) -> ParsedQuery {
    let raw = input.trim().to_string();
    let norm = normalize_name(&raw);
    ParsedQuery {
        tokens: norm.split(' ').filter(|s| !s.is_empty()).map(String::from).collect(),
        code: parse_code(&raw),
        dob: parse_dob(&raw),
        digits: normalize_phone(Some(&raw)),
        norm,
        raw,
    }
}

/// `/^[\d\s+()-]+$/` (ASCII digits)
fn looks_like_phone(raw: &str) -> bool {
    !raw.is_empty() && raw.chars().all(|c| c.is_ascii_digit() || c.is_whitespace() || matches!(c, '+' | '(' | ')' | '-'))
}

/// Higher is better; 0 means no meaningful match.
pub fn score_person(q: &ParsedQuery, p: &RankablePerson) -> i32 {
    let mut s: i32 = 0;
    if let Some(code) = &q.code
        && &p.person_code == code
    {
        s += 1000;
    }
    if let Some(dob) = &q.dob
        && &p.date_of_birth == dob
    {
        s += 400;
    }
    if q.digits.len() >= 4 && q.dob.is_none() {
        for ph in [&p.phone, &p.guardian_phone] {
            let d = normalize_phone(ph.as_deref());
            if d.is_empty() {
                continue;
            }
            if d == q.digits {
                s = s.max(500);
            } else if d.ends_with(&q.digits) {
                s = s.max(300);
            } else if d.contains(&q.digits) {
                s = s.max(150);
            }
        }
    }
    if !q.tokens.is_empty() && q.code.is_none() && q.dob.is_none() && !looks_like_phone(&q.raw) {
        let full = format!("{} {}", p.first_name_norm, p.last_name_norm);
        let swapped = format!("{} {}", p.last_name_norm, p.first_name_norm);
        if q.norm == full || q.norm == swapped {
            s += 800;
        }
        let mut token_score = 0;
        let words = [&p.first_name_norm, &p.last_name_norm];
        for t in &q.tokens {
            if words.iter().any(|w| *w == t) {
                token_score += 120;
            } else if words.iter().any(|w| w.starts_with(t.as_str())) {
                token_score += 90;
            } else if words.iter().any(|w| w.contains(t.as_str())) {
                token_score += 40;
            } else {
                return s; // every typed word must match something
            }
        }
        s += token_score;
    }
    s
}

#[cfg(test)]
mod tests {
    use super::*;

    fn person() -> RankablePerson {
        RankablePerson {
            person_code: "P-00042".into(),
            first_name_norm: "anbu".into(),
            last_name_norm: "selvam".into(),
            date_of_birth: "2016-04-09".into(),
            phone: Some("077 123 4567".into()),
            guardian_phone: None,
        }
    }

    #[test]
    fn parse_query_recognises_codes_and_dates() {
        assert_eq!(parse_query("p42").code.as_deref(), Some("P-00042"));
        assert_eq!(parse_query("P-00042").code.as_deref(), Some("P-00042"));
        assert_eq!(parse_query("9/4/2016").dob.as_deref(), Some("2016-04-09"));
        assert_eq!(parse_query("2016-04-09").dob.as_deref(), Some("2016-04-09"));
        assert_eq!(parse_query("31/02/2016").dob, None);
    }

    #[test]
    fn ranks_exact_code_above_name_matches() {
        assert!(score_person(&parse_query("P-00042"), &person()) > score_person(&parse_query("anbu"), &person()));
    }
    #[test]
    fn ranks_full_name_above_partial() {
        let full = score_person(&parse_query("anbu selvam"), &person());
        let part = score_person(&parse_query("anb"), &person());
        assert!(full > part);
        assert!(part > 0);
    }
    #[test]
    fn matches_phone_suffix_and_date_of_birth() {
        assert_eq!(score_person(&parse_query("4567"), &person()), 300);
        assert_eq!(score_person(&parse_query("09/04/2016"), &person()), 400);
    }
    #[test]
    fn gives_no_name_score_when_a_word_does_not_match() {
        assert_eq!(score_person(&parse_query("anbu zzz"), &person()), 0);
    }
}
