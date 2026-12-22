//! Port of `certificates.ts`: tiny safe template renderer, ordinals, serials, run labels, file stems.

use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashSet;

/// Template context: any JSON value (normally an object).
pub type TemplateContext = Value;

pub fn escape_html(value: &str) -> String {
    let mut out = String::with_capacity(value.len());
    for c in value.chars() {
        match c {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&#39;"),
            _ => out.push(c),
        }
    }
    out
}

/// Own-property path lookup; never walks prototypes. Arrays expose only `length` among identifier keys.
fn lookup(ctx: &Value, path: &str) -> Option<Value> {
    let mut cur = ctx.clone();
    for part in path.split('.') {
        cur = match &cur {
            Value::Object(m) => m.get(part)?.clone(),
            Value::Array(a) if part == "length" => Value::from(a.len()),
            _ => return None,
        };
    }
    Some(cur)
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct RenderOptions {
    /// placeholder paths inserted unescaped (trusted HTML, e.g. "signatures")
    pub raw_keys: Vec<String>,
}

fn is_js_space(c: char) -> bool {
    c.is_whitespace() || c == '\u{feff}'
}

fn js_number_to_string(n: &serde_json::Number) -> String {
    if let Some(i) = n.as_i64() {
        return i.to_string();
    }
    if let Some(u) = n.as_u64() {
        return u.to_string();
    }
    let f = n.as_f64().unwrap_or(f64::NAN);
    if f.fract() == 0.0 && f.abs() < 1e21 {
        format!("{f:.0}")
    } else {
        format!("{f}")
    }
}

/// Try to match `{{ path }}` at `chars[i..]`; returns (path, chars consumed).
fn match_placeholder(chars: &[char], i: usize) -> Option<(String, usize)> {
    if !(chars.get(i) == Some(&'{') && chars.get(i + 1) == Some(&'{')) {
        return None;
    }
    let mut k = i + 2;
    while k < chars.len() && is_js_space(chars[k]) {
        k += 1;
    }
    let ident = |k: &mut usize| -> bool {
        match chars.get(*k) {
            Some(c) if c.is_ascii_alphabetic() || *c == '_' => {
                *k += 1;
                while *k < chars.len() && (chars[*k].is_ascii_alphanumeric() || chars[*k] == '_') {
                    *k += 1;
                }
                true
            }
            _ => false,
        }
    };
    let start = k;
    if !ident(&mut k) {
        return None;
    }
    loop {
        let mut k2 = k;
        if chars.get(k2) == Some(&'.') {
            k2 += 1;
            if ident(&mut k2) {
                k = k2;
                continue;
            }
        }
        break;
    }
    let path: String = chars[start..k].iter().collect();
    while k < chars.len() && is_js_space(chars[k]) {
        k += 1;
    }
    if chars.get(k) == Some(&'}') && chars.get(k + 1) == Some(&'}') {
        Some((path, k + 2 - i))
    } else {
        None
    }
}

/// Tiny safe Mustache-style renderer: only {{path.to.value}} substitution, no logic.
/// Values are HTML-escaped; unknown placeholders render as an empty string.
pub fn render_template(template: &str, ctx: &TemplateContext, opts: &RenderOptions) -> String {
    let raw: HashSet<&str> = opts.raw_keys.iter().map(String::as_str).collect();
    let chars: Vec<char> = template.chars().collect();
    let mut out = String::new();
    let mut i = 0;
    while i < chars.len() {
        if chars[i] == '{' {
            if let Some((path, len)) = match_placeholder(&chars, i) {
                let s = match lookup(ctx, &path) {
                    Some(Value::String(s)) => Some(s),
                    Some(Value::Number(n)) => Some(js_number_to_string(&n)),
                    Some(Value::Bool(b)) => Some(b.to_string()),
                    _ => None, // missing, null, object/array
                };
                if let Some(s) = s {
                    out.push_str(&if raw.contains(path.as_str()) { s } else { escape_html(&s) });
                }
                i += len;
                continue;
            }
        }
        out.push(chars[i]);
        i += 1;
    }
    out
}

pub const CERTIFICATE_PLACEHOLDERS: [&str; 18] = [
    "participant.fullName",
    "participant.fullNameTa",
    "participant.indexNumber",
    "participant.school",
    "participant.grade",
    "competition.name",
    "category.name",
    "place",
    "placeOrdinal",
    "edition.name",
    "edition.year",
    "date",
    "serial",
    "verifyUrl",
    "qrDataUrl",
    "logoUrl",
    "backgroundUrl",
    "signatures",
];

pub fn ordinal_en(n: i64) -> String {
    let mod100 = n % 100;
    if (11..=13).contains(&mod100) {
        return format!("{n}th");
    }
    match n % 10 {
        1 => format!("{n}st"),
        2 => format!("{n}nd"),
        3 => format!("{n}rd"),
        _ => format!("{n}th"),
    }
}

const TA_ORDINALS: [&str; 10] = [
    "முதலாம்",
    "இரண்டாம்",
    "மூன்றாம்",
    "நான்காம்",
    "ஐந்தாம்",
    "ஆறாம்",
    "ஏழாம்",
    "எட்டாம்",
    "ஒன்பதாம்",
    "பத்தாம்",
];

pub fn ordinal_ta(n: i64) -> String {
    if (1..=10).contains(&n) {
        TA_ORDINALS[(n - 1) as usize].to_string()
    } else {
        format!("{n}ஆம்")
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Locale {
    En,
    Ta,
}

pub fn ordinal(n: i64, locale: Locale) -> String {
    match locale {
        Locale::Ta => ordinal_ta(n),
        Locale::En => ordinal_en(n),
    }
}

/// e.g. format_serial("CERT", 2026, 7, None) => "CERT-2026-00007" (TS default width = 5)
/// "5 January 2026" / "5 ஜனவரி, 2026": the long date of the en-GB and ta-LK locales.
pub fn long_date(date: chrono::NaiveDate, locale: Locale) -> String {
    use chrono::Datelike;
    const EN: [&str; 12] = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    const TA: [&str; 12] = ["ஜனவரி", "பிப்ரவரி", "மார்ச்", "ஏப்ரல்", "மே", "ஜூன்", "ஜூலை", "ஆகஸ்ட்", "செப்டம்பர்", "அக்டோபர்", "நவம்பர்", "டிசம்பர்"];
    let (d, m, y) = (date.day(), date.month0() as usize, date.year());
    match locale {
        Locale::En => format!("{d} {} {y}", EN[m]),
        Locale::Ta => format!("{d} {}, {y}", TA[m]),
    }
}

pub fn format_serial(prefix: &str, year: i64, seq: i64, width: Option<usize>) -> String {
    let width = width.unwrap_or(5);
    let s = seq.to_string();
    let padded = if s.len() >= width { s } else { format!("{}{}", "0".repeat(width - s.len()), s) };
    [prefix.to_string(), year.to_string(), padded]
        .into_iter()
        .filter(|p| !p.is_empty())
        .collect::<Vec<_>>()
        .join("-")
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RunLabel {
    pub base: String,
    pub part: u64,
    pub parts: u64,
}

fn parse_digits(s: &[char]) -> u64 {
    s.iter().fold(0u64, |acc, c| acc.saturating_mul(10).saturating_add(c.to_digit(10).unwrap() as u64))
}

fn is_line_terminator(c: char) -> bool {
    matches!(c, '\n' | '\r' | '\u{2028}' | '\u{2029}')
}

/// Runs over the batch size are stored as separate batches labelled "<label> (2/5)".
/// Equivalent of /^(.*?)\s*\((\d+)\/(\d+)\)$/ on the trimmed label.
pub fn parse_run_label(label: Option<&str>) -> Option<RunLabel> {
    let t = label.unwrap_or("").trim_matches(is_js_space);
    let chars: Vec<char> = t.chars().collect();
    let mut end = chars.len();
    if end == 0 || chars[end - 1] != ')' {
        return None;
    }
    end -= 1;
    let pe = end;
    while end > 0 && chars[end - 1].is_ascii_digit() {
        end -= 1;
    }
    let parts_digits = &chars[end..pe];
    if parts_digits.is_empty() || end == 0 || chars[end - 1] != '/' {
        return None;
    }
    end -= 1;
    let qe = end;
    while end > 0 && chars[end - 1].is_ascii_digit() {
        end -= 1;
    }
    let part_digits = &chars[end..qe];
    if part_digits.is_empty() || end == 0 || chars[end - 1] != '(' {
        return None;
    }
    end -= 1;
    let base: String = chars[..end].iter().collect::<String>().trim_end_matches(is_js_space).to_string();
    if base.chars().any(is_line_terminator) {
        return None;
    }
    let part = parse_digits(part_digits);
    let parts = parse_digits(parts_digits);
    if parts > 1 && part >= 1 && part <= parts {
        Some(RunLabel { base, part, parts })
    } else {
        None
    }
}

/// Safe file-name stem for downloads.
pub fn file_stem(input: Option<&str>, fallback: &str) -> String {
    let mut s = String::new();
    let mut in_bad = false;
    for c in input.unwrap_or("").chars() {
        if c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-') {
            s.push(c);
            in_bad = false;
        } else if !in_bad {
            s.push('-');
            in_bad = true;
        }
    }
    let trimmed: String = s.trim_matches('-').chars().take(60).collect();
    if trimmed.is_empty() { fallback.to_string() } else { trimmed }
}

#[cfg(test)]
mod tests {
    #[test]
    fn long_date_per_locale() {
        let d = chrono::NaiveDate::from_ymd_opt(2026, 1, 5).unwrap();
        assert_eq!(super::long_date(d, super::Locale::En), "5 January 2026");
        assert_eq!(super::long_date(d, super::Locale::Ta), "5 ஜனவரி, 2026");
    }

    use super::*;
    use serde_json::json;

    fn ctx() -> Value {
        json!({
            "participant": { "fullName": "Anna <b>&\"'", "indexNumber": "26-JR-0042" },
            "place": 1,
            "edition": { "year": 2026 },
            "signatures": "<div>Sig</div>",
            "empty": null,
        })
    }
    fn rt(t: &str) -> String {
        render_template(t, &ctx(), &RenderOptions::default())
    }

    #[test]
    fn substitutes_nested_placeholders_and_escapes() {
        assert_eq!(
            rt("<h1>{{participant.fullName}}</h1> {{ place }} {{edition.year}}"),
            "<h1>Anna &lt;b&gt;&amp;&quot;&#39;</h1> 1 2026"
        );
    }
    #[test]
    fn unknown_null_and_object_values_render_empty() {
        assert_eq!(rt("[{{nope}}][{{empty}}][{{participant}}][{{a.b.c}}]"), "[][][][]");
    }
    #[test]
    fn does_not_expose_prototype_properties() {
        assert_eq!(rt("{{constructor}}{{__proto__}}{{participant.toString}}"), "");
    }
    #[test]
    fn raw_keys_opt_out_of_escaping_only_for_listed_paths() {
        let o = RenderOptions { raw_keys: vec!["signatures".into()] };
        assert_eq!(
            render_template("{{signatures}}|{{participant.fullName}}", &ctx(), &o),
            "<div>Sig</div>|Anna &lt;b&gt;&amp;&quot;&#39;"
        );
        assert_eq!(rt("{{signatures}}"), "&lt;div&gt;Sig&lt;/div&gt;");
    }
    #[test]
    fn does_not_evaluate_values_containing_placeholders() {
        let c = json!({"x": "{{y}}", "y": "boom"});
        assert_eq!(render_template("{{x}}", &c, &RenderOptions::default()), "{{y}}");
    }
    #[test]
    fn leaves_malformed_placeholders_alone() {
        assert_eq!(render_template("{{ 1bad }} {{a b}}", &json!({}), &RenderOptions::default()), "{{ 1bad }} {{a b}}");
    }
    #[test]
    fn escape_html_escapes() {
        assert_eq!(escape_html("<&>"), "&lt;&amp;&gt;");
    }
    #[test]
    fn ordinals_english() {
        let got: Vec<String> = [1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101, 111].into_iter().map(ordinal_en).collect();
        assert_eq!(got, vec!["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "23rd", "101st", "111th"]);
    }
    #[test]
    fn ordinals_tamil() {
        assert_eq!(ordinal_ta(1), "முதலாம்");
        assert_eq!(ordinal_ta(2), "இரண்டாம்");
        assert_eq!(ordinal_ta(3), "மூன்றாம்");
        assert_eq!(ordinal_ta(15), "15ஆம்");
    }
    #[test]
    fn ordinals_dispatch_by_locale() {
        assert_eq!(ordinal(1, Locale::En), "1st");
        assert_eq!(ordinal(1, Locale::Ta), "முதலாம்");
    }
    #[test]
    fn format_serial_pads() {
        assert_eq!(format_serial("CERT", 2026, 7, None), "CERT-2026-00007");
        assert_eq!(format_serial("", 2026, 123, Some(3)), "2026-123");
    }
    #[test]
    fn run_labels_parse_part_parts_suffixes() {
        assert_eq!(parse_run_label(Some("Winners (2/5)")), Some(RunLabel { base: "Winners".into(), part: 2, parts: 5 }));
        assert_eq!(parse_run_label(Some("(1/2)")), Some(RunLabel { base: "".into(), part: 1, parts: 2 }));
        assert_eq!(parse_run_label(Some("Winners")), None);
        assert_eq!(parse_run_label(Some("Winners (1/1)")), None);
        assert_eq!(parse_run_label(None), None);
    }
    #[test]
    fn makes_safe_file_stems() {
        assert_eq!(file_stem(Some("Grade 1 / Winners (1/2)"), "certificates"), "Grade-1-Winners-1-2");
        assert_eq!(file_stem(Some("   "), "certificates"), "certificates");
    }
    #[test]
    fn placeholder_list_has_all_entries() {
        assert_eq!(CERTIFICATE_PLACEHOLDERS.len(), 18);
    }
}
