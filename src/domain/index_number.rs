//! Port of `indexNumber.ts`: index-number pattern formatting/validation (hand-written token scanner,
//! equivalent to /\{(YYYY|YY|CAT|SEQ(?::(\d+))?)\}/g).

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "UPPERCASE")]
pub enum SequenceScope {
    Edition,
    Category,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IndexParts {
    pub year: i64,
    pub category_code: String,
    pub seq: i64,
}

/// `Partial<IndexParts>`.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct IndexPartsOverride {
    pub year: Option<i64>,
    pub category_code: Option<String>,
    pub seq: Option<i64>,
}

pub const DEFAULT_INDEX_PATTERN: &str = "{YY}-{CAT}-{SEQ:4}";

enum Token {
    Yyyy,
    Yy,
    Cat,
    Seq(Option<usize>),
}

/// Try to match a token at `chars[i]` (which must be '{'); returns (token, length in chars).
fn match_token(chars: &[char], i: usize) -> Option<(Token, usize)> {
    let rest = &chars[i..];
    let starts = |s: &str| {
        let n = s.chars().count();
        rest.len() >= n && rest.iter().zip(s.chars()).all(|(a, b)| *a == b)
    };
    if starts("{YYYY}") {
        return Some((Token::Yyyy, 6));
    }
    if starts("{YY}") {
        return Some((Token::Yy, 4));
    }
    if starts("{CAT}") {
        return Some((Token::Cat, 5));
    }
    if starts("{SEQ}") {
        return Some((Token::Seq(None), 5));
    }
    if starts("{SEQ:") {
        let mut k = 5;
        while k < rest.len() && rest[k].is_ascii_digit() {
            k += 1;
        }
        if k > 5 && k < rest.len() && rest[k] == '}' {
            let w: String = rest[5..k].iter().collect();
            // unparseable (absurdly large) widths are treated as 0
            return Some((Token::Seq(Some(w.parse::<usize>().unwrap_or(0))), k + 1));
        }
    }
    None
}

/// Replace every token via `f`; everything else is copied verbatim.
fn replace_tokens(pattern: &str, mut f: impl FnMut(Token) -> String) -> String {
    let chars: Vec<char> = pattern.chars().collect();
    let mut out = String::new();
    let mut i = 0;
    while i < chars.len() {
        if chars[i] == '{' {
            if let Some((tok, len)) = match_token(&chars, i) {
                out.push_str(&f(tok));
                i += len;
                continue;
            }
        }
        out.push(chars[i]);
        i += 1;
    }
    out
}

fn pad_start(s: String, width: usize) -> String {
    let len = s.encode_utf16().count();
    if len >= width {
        s
    } else {
        format!("{}{}", "0".repeat(width - len), s)
    }
}

pub fn format_index_number(pattern: &str, parts: &IndexParts) -> String {
    replace_tokens(pattern, |tok| match tok {
        Token::Yyyy => pad_start(parts.year.to_string(), 4),
        Token::Yy => pad_start((parts.year % 100).to_string(), 2),
        Token::Cat => parts.category_code.clone(),
        Token::Seq(w) => pad_start(parts.seq.to_string(), w.unwrap_or(0)),
    })
}

pub fn preview_index_number(pattern: &str, parts: &IndexPartsOverride) -> String {
    format_index_number(
        pattern,
        &IndexParts {
            year: parts.year.unwrap_or(2026),
            category_code: parts.category_code.clone().unwrap_or_else(|| "JR".to_string()),
            seq: parts.seq.unwrap_or(42),
        },
    )
}

/// Returns a list of problems; empty when the pattern is usable.
pub fn validate_index_pattern(pattern: &str) -> Vec<String> {
    let mut errors = Vec::new();
    if pattern.trim_matches(|c: char| c.is_whitespace() || c == '\u{feff}').is_empty() {
        errors.push("empty".to_string());
    }
    // /\{SEQ(:\d+)?\}/.test(pattern)
    let chars: Vec<char> = pattern.chars().collect();
    let has_seq = (0..chars.len()).any(|i| {
        chars[i] == '{' && matches!(match_token(&chars, i), Some((Token::Seq(_), _)))
    });
    if !has_seq {
        errors.push("missing-seq".to_string());
    }
    let leftovers = replace_tokens(pattern, |_| String::new());
    if leftovers.contains(['{', '}']) {
        errors.push("unknown-token".to_string());
    }
    errors
}

/// Scope key under which a sequence counter lives.
pub fn sequence_key(scope: SequenceScope, category_code: &str) -> String {
    match scope {
        SequenceScope::Category => format!("CAT:{category_code}"),
        SequenceScope::Edition => "EDITION".to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn p(year: i64, cat: &str, seq: i64) -> IndexParts {
        IndexParts { year, category_code: cat.into(), seq }
    }

    #[test]
    fn formats_the_default_pattern() {
        assert_eq!(format_index_number(DEFAULT_INDEX_PATTERN, &p(2026, "JR", 42)), "26-JR-0042");
    }
    #[test]
    fn supports_yyyy_and_custom_widths() {
        assert_eq!(format_index_number("{YYYY}/{CAT}/{SEQ:6}", &p(2026, "U10", 7)), "2026/U10/000007");
    }
    #[test]
    fn pads_yy_and_does_not_truncate_long_sequences() {
        assert_eq!(format_index_number("{YY}-{SEQ:2}", &p(2005, "X", 12345)), "05-12345");
    }
    #[test]
    fn seq_without_width_is_unpadded() {
        assert_eq!(format_index_number("{SEQ}", &p(2026, "X", 5)), "5");
    }
    #[test]
    fn leaves_unknown_tokens_untouched() {
        assert_eq!(format_index_number("{FOO}-{SEQ:2}", &p(2026, "X", 5)), "{FOO}-05");
    }
    #[test]
    fn preview_renders_sample() {
        assert_eq!(preview_index_number(DEFAULT_INDEX_PATTERN, &IndexPartsOverride::default()), "26-JR-0042");
    }
    #[test]
    fn preview_accepts_overrides() {
        let o = IndexPartsOverride { category_code: Some("SR".into()), seq: Some(1), ..Default::default() };
        assert_eq!(preview_index_number("{CAT}{SEQ:3}", &o), "SR001");
    }
    #[test]
    fn validate_accepts_default() {
        assert_eq!(validate_index_pattern(DEFAULT_INDEX_PATTERN), Vec::<String>::new());
    }
    #[test]
    fn validate_requires_seq() {
        assert!(validate_index_pattern("{YY}-{CAT}").contains(&"missing-seq".to_string()));
    }
    #[test]
    fn validate_flags_unknown_tokens() {
        assert!(validate_index_pattern("{ABC}{SEQ:3}").contains(&"unknown-token".to_string()));
    }
    #[test]
    fn validate_flags_empty() {
        assert!(validate_index_pattern("  ").contains(&"empty".to_string()));
    }
    #[test]
    fn sequence_key_scopes() {
        assert_eq!(sequence_key(SequenceScope::Edition, "JR"), "EDITION");
        assert_eq!(sequence_key(SequenceScope::Category, "JR"), "CAT:JR");
    }
}
