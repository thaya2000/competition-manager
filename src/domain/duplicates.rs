//! Port of `src/domain/duplicates.ts`: name/phone normalisation and duplicate detection.
//!
//! Difference from TS: `normalize_name` does not apply Unicode NFKC normalisation (no
//! normalisation crate available). Precomposed input is unaffected; compatibility forms
//! (full-width letters, ligatures) are not folded.

use serde::{Deserialize, Serialize};

/// Minimal person view used for duplicate detection (`PersonLike` in TS).
#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PersonLike {
    pub id: String,
    pub first_name: String,
    pub last_name: String,
    /// ISO date (YYYY-MM-DD) or None
    pub date_of_birth: Option<String>,
    #[serde(default)]
    pub phone: Option<String>,
}

/// `Omit<PersonLike, "id"> & { id?: string }`
#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DuplicateCandidate {
    #[serde(default)]
    pub id: Option<String>,
    pub first_name: String,
    pub last_name: String,
    pub date_of_birth: Option<String>,
    #[serde(default)]
    pub phone: Option<String>,
}

/// Anything that looks like a person for duplicate purposes.
pub trait PersonRef {
    fn id(&self) -> Option<&str>;
    fn first_name(&self) -> &str;
    fn last_name(&self) -> &str;
    fn date_of_birth(&self) -> Option<&str>;
    fn phone(&self) -> Option<&str>;
}

impl PersonRef for PersonLike {
    fn id(&self) -> Option<&str> {
        Some(&self.id)
    }
    fn first_name(&self) -> &str {
        &self.first_name
    }
    fn last_name(&self) -> &str {
        &self.last_name
    }
    fn date_of_birth(&self) -> Option<&str> {
        self.date_of_birth.as_deref()
    }
    fn phone(&self) -> Option<&str> {
        self.phone.as_deref()
    }
}

impl PersonRef for DuplicateCandidate {
    fn id(&self) -> Option<&str> {
        self.id.as_deref()
    }
    fn first_name(&self) -> &str {
        &self.first_name
    }
    fn last_name(&self) -> &str {
        &self.last_name
    }
    fn date_of_birth(&self) -> Option<&str> {
        self.date_of_birth.as_deref()
    }
    fn phone(&self) -> Option<&str> {
        self.phone.as_deref()
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DuplicateResult<T> {
    pub exact: Vec<T>,
    pub likely: Vec<T>,
}

/// True for Unicode combining marks (category M) in the scripts we care about
/// (Tamil exact; other Indic scripts and general combining blocks approximated).
pub fn is_mark(c: char) -> bool {
    let u = c as u32;
    matches!(u,
        0x0300..=0x036F | 0x0483..=0x0489 | 0x0591..=0x05BD | 0x05BF | 0x05C1..=0x05C2
        | 0x05C4..=0x05C5 | 0x05C7 | 0x0610..=0x061A | 0x064B..=0x065F | 0x0670
        | 0x06D6..=0x06DC | 0x06DF..=0x06E4 | 0x06E7..=0x06E8 | 0x06EA..=0x06ED
        // Devanagari, Bengali, Gurmukhi, Gujarati, Oriya
        | 0x0900..=0x0903 | 0x093A..=0x093C | 0x093E..=0x094F | 0x0951..=0x0957 | 0x0962..=0x0963
        | 0x0981..=0x0983 | 0x09BC | 0x09BE..=0x09CD | 0x09D7 | 0x09E2..=0x09E3
        | 0x0A01..=0x0A03 | 0x0A3C..=0x0A51 | 0x0A70..=0x0A71 | 0x0A75
        | 0x0A81..=0x0A83 | 0x0ABC | 0x0ABE..=0x0ACD | 0x0AE2..=0x0AE3
        | 0x0B01..=0x0B03 | 0x0B3C | 0x0B3E..=0x0B57 | 0x0B62..=0x0B63
        // Tamil
        | 0x0B82 | 0x0BBE..=0x0BCD | 0x0BD7
        // Telugu, Kannada, Malayalam, Sinhala
        | 0x0C00..=0x0C04 | 0x0C3E..=0x0C56 | 0x0C62..=0x0C63
        | 0x0C81..=0x0C83 | 0x0CBC | 0x0CBE..=0x0CD6 | 0x0CE2..=0x0CE3
        | 0x0D00..=0x0D03 | 0x0D3B..=0x0D3C | 0x0D3E..=0x0D4D | 0x0D57 | 0x0D62..=0x0D63
        | 0x0D81..=0x0D83 | 0x0DCA..=0x0DDF | 0x0DF2..=0x0DF3
        // Thai
        | 0x0E31 | 0x0E34..=0x0E3A | 0x0E47..=0x0E4E
        | 0x1AB0..=0x1AFF | 0x1DC0..=0x1DFF | 0x20D0..=0x20FF | 0xFE00..=0xFE0F | 0xFE20..=0xFE2F
    )
}

/// Trim, collapse spaces, lowercase, remove punctuation (letters/marks/digits of any script are kept).
pub fn normalize_name(input: &str) -> String {
    let lowered = input.to_lowercase();
    let kept: String = lowered
        .chars()
        .filter(|&c| c.is_alphabetic() || is_mark(c) || c.is_numeric() || c.is_whitespace())
        .collect();
    kept.split_whitespace().collect::<Vec<_>>().join(" ")
}

pub fn normalize_phone(input: Option<&str>) -> String {
    input.unwrap_or("").chars().filter(|c| c.is_ascii_digit()).collect()
}

pub fn levenshtein(a: &str, b: &str) -> usize {
    if a == b {
        return 0;
    }
    let a: Vec<char> = a.chars().collect();
    let b: Vec<char> = b.chars().collect();
    if a.is_empty() {
        return b.len();
    }
    if b.is_empty() {
        return a.len();
    }
    let mut prev: Vec<usize> = (0..=b.len()).collect();
    for i in 1..=a.len() {
        let mut cur = vec![i];
        for j in 1..=b.len() {
            let cost = usize::from(a[i - 1] != b[j - 1]);
            cur.push((prev[j] + 1).min(cur[j - 1] + 1).min(prev[j - 1] + cost));
        }
        prev = cur;
    }
    prev[b.len()]
}

fn full_name(p: &impl PersonRef) -> String {
    normalize_name(&format!("{} {}", p.first_name(), p.last_name()))
}
fn swapped_name(p: &impl PersonRef) -> String {
    normalize_name(&format!("{} {}", p.last_name(), p.first_name()))
}

/// Levenshtein <= max_distance on full name, in given or first/last swapped order.
pub fn names_similar_within(a: &impl PersonRef, b: &impl PersonRef, max_distance: usize) -> bool {
    let fa = full_name(a);
    levenshtein(&fa, &full_name(b)) <= max_distance || levenshtein(&fa, &swapped_name(b)) <= max_distance
}

/// `names_similar` with the TS default `max_distance = 2`.
pub fn names_similar(a: &impl PersonRef, b: &impl PersonRef) -> bool {
    names_similar_within(a, b, 2)
}

fn non_empty(s: Option<&str>) -> Option<&str> {
    s.filter(|v| !v.is_empty())
}

pub fn is_exact_duplicate(a: &impl PersonRef, b: &impl PersonRef) -> bool {
    non_empty(a.date_of_birth()).is_some()
        && a.date_of_birth() == b.date_of_birth()
        && normalize_name(a.first_name()) == normalize_name(b.first_name())
        && normalize_name(a.last_name()) == normalize_name(b.last_name())
}

pub fn find_duplicates<C: PersonRef, T: PersonRef + Clone>(candidate: &C, existing: &[T]) -> DuplicateResult<T> {
    let mut exact = Vec::new();
    let mut likely = Vec::new();
    let phone = normalize_phone(candidate.phone());
    let cand_id = non_empty(candidate.id());
    for p in existing {
        if let Some(id) = cand_id
            && p.id() == Some(id)
        {
            continue;
        }
        if is_exact_duplicate(candidate, p) {
            exact.push(p.clone());
            continue;
        }
        let similar = names_similar(candidate, p);
        let same_dob = non_empty(candidate.date_of_birth()).is_some() && candidate.date_of_birth() == p.date_of_birth();
        let same_phone = !phone.is_empty() && phone == normalize_phone(p.phone());
        if (same_dob || same_phone) && similar {
            likely.push(p.clone());
        }
    }
    DuplicateResult { exact, likely }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn p(id: &str, first: &str, last: &str, dob: Option<&str>, phone: Option<&str>) -> PersonLike {
        PersonLike {
            id: id.into(),
            first_name: first.into(),
            last_name: last.into(),
            date_of_birth: dob.map(Into::into),
            phone: phone.map(Into::into),
        }
    }
    fn ids(v: &[PersonLike]) -> Vec<&str> {
        v.iter().map(|e| e.id.as_str()).collect()
    }

    #[test]
    fn normalize_name_trims_collapses_lowercases_strips_punctuation() {
        assert_eq!(normalize_name("  Mary-Anne   O'Brien. "), "maryanne obrien");
    }
    #[test]
    fn normalize_name_keeps_tamil_letters_and_combining_marks() {
        assert_eq!(normalize_name(" தமிழ்  நாடு "), "தமிழ் நாடு");
    }
    #[test]
    fn levenshtein_computes_distances() {
        assert_eq!(levenshtein("", "abc"), 3);
        assert_eq!(levenshtein("kitten", "sitting"), 3);
        assert_eq!(levenshtein("same", "same"), 0);
    }
    #[test]
    fn normalize_phone_keeps_digits_only() {
        assert_eq!(normalize_phone(Some("+94 77-123 4567")), "94771234567");
    }

    fn existing() -> Vec<PersonLike> {
        vec![
            p("1", "Anna", "Perera", Some("2012-05-01"), Some("0771234567")),
            p("2", "Kumar", "Silva", Some("2011-01-01"), Some("0711111111")),
            p("3", "Zed", "Other", None, Some("0700000000")),
        ]
    }
    const NONE: DuplicateResult<PersonLike> = DuplicateResult { exact: Vec::new(), likely: Vec::new() };

    #[test]
    fn finds_exact_match_ignoring_case_punctuation_spacing() {
        let r = find_duplicates(&p("x", " anna ", "PERERA.", Some("2012-05-01"), None), &existing());
        assert_eq!(ids(&r.exact), vec!["1"]);
        assert!(r.likely.is_empty());
    }
    #[test]
    fn exact_requires_same_dob() {
        let r = find_duplicates(&p("x", "Anna", "Perera", Some("2012-05-02"), None), &existing());
        assert!(r.exact.is_empty());
    }
    #[test]
    fn likely_swapped_first_last_with_same_dob() {
        let r = find_duplicates(&p("x", "Perera", "Anna", Some("2012-05-01"), None), &existing());
        assert!(r.exact.is_empty());
        assert_eq!(ids(&r.likely), vec!["1"]);
    }
    #[test]
    fn likely_typo_within_distance_2_and_same_dob() {
        let r = find_duplicates(&p("x", "Ana", "Pereira", Some("2012-05-01"), None), &existing());
        assert_eq!(ids(&r.likely), vec!["1"]);
    }
    #[test]
    fn not_likely_when_distance_over_2() {
        let r = find_duplicates(&p("x", "Annabelle", "Perera", Some("2012-05-01"), None), &existing());
        assert!(r.likely.is_empty());
    }
    #[test]
    fn likely_same_phone_and_similar_name_different_dob() {
        let r = find_duplicates(&p("x", "Anna", "Perrera", Some("2013-01-01"), Some("077 123 4567")), &existing());
        assert_eq!(ids(&r.likely), vec!["1"]);
    }
    #[test]
    fn same_phone_but_different_name_is_not_flagged() {
        let r = find_duplicates(&p("x", "Totally", "Different", None, Some("0771234567")), &existing());
        assert_eq!(r, NONE);
    }
    #[test]
    fn null_dob_never_counts_as_same_dob() {
        let r = find_duplicates(&p("x", "Zed", "Other", None, None), &existing());
        assert_eq!(r, NONE);
    }
    #[test]
    fn ignores_itself_when_id_given() {
        let ex = existing();
        let r = find_duplicates(&ex[0], &ex);
        assert!(r.exact.is_empty());
    }
}
