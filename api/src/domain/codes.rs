//! A short code for a category or event when none was typed.

/// From the name: the first letters of several words (numbers kept whole), else the first three letters.
/// A number is added until it differs from every code in `taken`.
pub fn make_code(name: &str, taken: &[String]) -> String {
    let words: Vec<&str> = name.split(|c: char| !c.is_ascii_alphanumeric()).filter(|w| !w.is_empty()).collect();
    let base: String = match words.as_slice() {
        [] => "C".into(),
        [word] => word.chars().take(3).collect(),
        many => many
            .iter()
            .map(|w| if w.chars().all(|c| c.is_ascii_digit()) { w.to_string() } else { w.chars().take(1).collect() })
            .collect(),
    };
    let base: String = base.to_ascii_uppercase().chars().take(8).collect();
    let free = |code: &String| !taken.iter().any(|t| t.eq_ignore_ascii_case(code));
    if free(&base) {
        return base;
    }
    (2..).map(|n| format!("{base}{n}")).find(free).unwrap_or(base)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_like_the_name() {
        assert_eq!(make_code("Junior", &[]), "JUN");
        assert_eq!(make_code("Under 10", &[]), "U10");
        assert_eq!(make_code("Group song (boys)", &[]), "GSB");
        assert_eq!(make_code("பேச்சு", &[]), "C");
    }

    #[test]
    fn never_repeats_a_code() {
        assert_eq!(make_code("Junior", &["jun".into(), "JUN2".into()]), "JUN3");
    }
}
