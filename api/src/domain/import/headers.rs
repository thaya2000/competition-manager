//! Port of `import/headers.ts`: guess the column mapping from header cells (English and Tamil).
//!
//! Difference from TS: no Unicode NFKC normalisation (see `duplicates::normalize_name`).

use super::types::{IMPORT_FIELDS, ImportField};
use crate::domain::duplicates::is_mark;
use std::collections::{BTreeMap, HashSet};

/// Lowercase, drop everything but letters, marks and digits (any script).
pub fn normalize_header(h: &str) -> String {
    h.to_lowercase().chars().filter(|&c| c.is_alphabetic() || is_mark(c) || c.is_numeric()).collect()
}

/// Normalized synonyms, English and Tamil (spaces and punctuation removed).
fn synonyms(f: ImportField) -> &'static [&'static str] {
    use ImportField::*;
    match f {
        FirstName => &["firstname", "givenname", "forename", "fname", "first", "முதல்பெயர்", "இயற்பெயர்", "பெயர்"],
        LastName => &["lastname", "surname", "familyname", "lname", "last", "கடைசிபெயர்", "குடும்பப்பெயர்", "குடும்பபெயர்", "பின்பெயர்"],
        FirstNameTa => &["firstnameta", "firstnametamil", "tamilfirstname", "fnameta", "முதல்பெயர்தமிழ்", "பெயர்தமிழ்"],
        LastNameTa => &["lastnameta", "lastnametamil", "tamillastname", "surnameta", "surnametamil", "கடைசிபெயர்தமிழ்", "குடும்பப்பெயர்தமிழ்"],
        DateOfBirth => &["dateofbirth", "dob", "birthdate", "birthday", "born", "பிறந்ததிகதி", "பிறந்ததேதி", "பிறந்தநாள்", "பிறந்ததினம்", "பிறப்புதிகதி"],
        School => &["school", "schoolname", "institution", "பள்ளி", "பாடசாலை", "பள்ளிபெயர்"],
        Grade => &["grade", "class", "standard", "வகுப்பு", "தரம்"],
        Category => &["category", "agecategory", "agegroup", "group", "பிரிவு", "வயதுப்பிரிவு", "வயதுபிரிவு"],
        Competitions => &["competitions", "competition", "events", "event", "items", "போட்டிகள்", "போட்டி", "நிகழ்வுகள்"],
        Phone => &["phone", "phonenumber", "mobile", "contact", "contactnumber", "tel", "telephone", "தொலைபேசி", "கைப்பேசி", "தொடர்புஎண்"],
        GuardianName => &["guardian", "guardianname", "parent", "parentname", "பாதுகாவலர்", "பெற்றோர்", "பாதுகாவலர்பெயர்"],
        GuardianPhone => &["guardianphone", "guardiancontact", "parentphone", "parentcontact", "பாதுகாவலர்தொலைபேசி"],
        Email => &["email", "emailaddress", "mail", "மின்னஞ்சல்"],
        Address => &["address", "homeaddress", "முகவரி"],
    }
}

/// A header cell may hold several languages, e.g. "First name" newline "முதல் பெயர்", or "A / B".
fn header_tokens(h: &str) -> Vec<String> {
    let mut parts: Vec<String> = h
        .split(['\n', '\r', '/', '|'])
        .map(normalize_header)
        .filter(|s| !s.is_empty())
        .collect();
    let whole = normalize_header(h);
    if !whole.is_empty() && !parts.contains(&whole) {
        parts.push(whole);
    }
    parts
}

fn score(tokens: &[String], field: ImportField) -> usize {
    let mut best = 0;
    for t in tokens {
        for s in synonyms(field) {
            let len = s.chars().count();
            if t == s {
                best = best.max(100 + len);
            } else if len >= 4 && t.contains(s) {
                best = best.max(len);
            }
        }
    }
    best
}

/// Maps each field to a column index (or None). Each column is used at most once.
pub fn guess_mapping<S: AsRef<str>>(headers: &[S]) -> BTreeMap<ImportField, Option<usize>> {
    let tokens: Vec<Vec<String>> = headers.iter().map(|h| header_tokens(h.as_ref())).collect();
    let mut pairs: Vec<(usize, ImportField, usize)> = Vec::new();
    for (col, t) in tokens.iter().enumerate() {
        for &field in IMPORT_FIELDS.iter() {
            let s = score(t, field);
            if s > 0 {
                pairs.push((col, field, s));
            }
        }
    }
    pairs.sort_by(|a, b| b.2.cmp(&a.2).then(a.0.cmp(&b.0))); // stable
    let mut out: BTreeMap<ImportField, Option<usize>> = IMPORT_FIELDS.iter().map(|&f| (f, None)).collect();
    let mut used: HashSet<usize> = HashSet::new();
    for (col, field, _) in pairs {
        if out[&field].is_some() || used.contains(&col) {
            continue;
        }
        out.insert(field, Some(col));
        used.insert(col);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use ImportField::*;

    fn check(m: &BTreeMap<ImportField, Option<usize>>, exp: &[(ImportField, usize)]) {
        for (f, c) in exp {
            assert_eq!(m[f], Some(*c), "field {f:?}");
        }
    }

    #[test]
    fn maps_english_headers() {
        let m = guess_mapping(&["First Name", "Surname", "DOB", "School", "Grade", "Age Category", "Competitions", "Mobile", "Parent Name"]);
        check(&m, &[(FirstName, 0), (LastName, 1), (DateOfBirth, 2), (School, 3), (Grade, 4), (Category, 5), (Competitions, 6), (Phone, 7), (GuardianName, 8)]);
    }
    #[test]
    fn maps_tamil_headers() {
        let m = guess_mapping(&["முதல் பெயர்", "குடும்பப் பெயர்", "பிறந்த திகதி", "பாடசாலை", "வகுப்பு", "பிரிவு", "போட்டிகள்", "தொலைபேசி", "பெற்றோர்"]);
        check(&m, &[(FirstName, 0), (LastName, 1), (DateOfBirth, 2), (School, 3), (Grade, 4), (Category, 5), (Competitions, 6), (Phone, 7), (GuardianName, 8)]);
    }
    #[test]
    fn maps_the_fixture_header_row_keeping_tamil_name_columns_separate() {
        let h: Vec<&str> = "firstName,lastName,firstNameTa,lastNameTa,dateOfBirth,school,grade,category,competitions,phone,guardianName".split(',').collect();
        let m = guess_mapping(&h);
        check(&m, &[(FirstName, 0), (LastName, 1), (FirstNameTa, 2), (LastNameTa, 3), (DateOfBirth, 4), (Competitions, 8), (GuardianName, 10)]);
    }
    #[test]
    fn handles_bilingual_template_headers_newline_separated() {
        let m = guess_mapping(&["First name\nமுதல் பெயர்", "First name (Tamil)\nமுதல் பெயர் (தமிழ்)", "Last name\nகடைசி பெயர்"]);
        assert_eq!(m[&FirstName], Some(0));
        assert_eq!(m[&FirstNameTa], Some(1));
        assert_eq!(m[&LastName], Some(2));
    }
    #[test]
    fn leaves_unknown_columns_unmapped_and_uses_a_column_once() {
        let m = guess_mapping(&["Shoe size", "Phone"]);
        assert_eq!(m[&Phone], Some(1));
        assert_eq!(m[&GuardianPhone], None);
        assert_eq!(m.values().filter(|v| **v == Some(0)).count(), 0);
    }
}
