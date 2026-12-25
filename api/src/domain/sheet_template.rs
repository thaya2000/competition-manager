//! The mark sheet as an HTML design with `{{tags}}`. The marks table is always built by the app.
use serde::{Deserialize, Serialize};

/// The design used until one is imported, and the file offered for download.
pub const DEFAULT: &str = include_str!("sheet_default.html");

const MAX_BYTES: usize = 500_000;
const TABLE: &str = "marks_table";
const TAGS: [&str; 22] = [
    "logo", "footer_note",
    "edition_name", "venue", "kind", "category", "event", "round", "room", "time", "judge", "judge_slot", TABLE,
    "label_category", "label_event", "label_round", "label_room", "label_time", "label_judge", "label_judge_signature", "label_checked_by", "label_date",
];
/// Anything that could run, load from elsewhere or send the page somewhere else.
const FORBIDDEN: [&str; 11] = ["<script", "<iframe", "<frame", "<object", "<embed", "<link", "<meta", "<base", "<form", "@import", "javascript:"];

const MAX_TITLE: usize = 60;
const MAX_NOTE: usize = 200;
/// About 220 KB of picture.
const MAX_LOGO: usize = 300_000;

/// A small picture kept inside the design.
pub fn check_logo(logo: &str) -> Result<(), &'static str> {
    if logo.len() > MAX_LOGO {
        return Err("logoTooBig");
    }
    let data = ["png", "jpeg", "webp"].iter().find_map(|k| logo.strip_prefix(&format!("data:image/{k};base64,")));
    match data {
        Some(d) if !d.is_empty() && d.bytes().all(|b| b.is_ascii_alphanumeric() || b"+/=".contains(&b)) => Ok(()),
        _ => Err("logoType"),
    }
}

/// Wording in both languages; empty means "use the usual one".
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Words {
    pub en: String,
    pub ta: String,
}

impl Words {
    pub fn get(&self, locale: &str) -> &str {
        let ta = self.ta.trim();
        if locale == "ta" && !ta.is_empty() { ta } else { self.en.trim() }
    }
}

/// What the sheet shows. Everything is on unless switched off.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Options {
    pub title: Words,
    pub footer_note: Words,
    /// A `data:image/...;base64,` picture shown above the name.
    pub logo: Option<String>,
    /// Heading and rule colour as `#rrggbb`; none keeps the design's own.
    pub colour: Option<String>,
    pub venue: bool,
    pub details: bool,
    pub category: bool,
    pub event: bool,
    pub round: bool,
    pub room: bool,
    pub time: bool,
    pub judge: bool,
    pub judge_signature: bool,
    pub sign_date: bool,
    pub remarks: bool,
    pub signatures: bool,
    pub checked_by: bool,
    pub footer: bool,
}

impl Default for Options {
    fn default() -> Self {
        Self { title: Words::default(), footer_note: Words::default(), logo: None, colour: None, venue: true, details: true, category: true, event: true, round: true, room: true, time: true, judge: true, judge_signature: true, sign_date: true, remarks: true, signatures: true, checked_by: true, footer: true }
    }
}

impl Options {
    pub fn check(&self) -> Result<(), &'static str> {
        let too_long = |w: &Words, max: usize| w.en.chars().count() > max || w.ta.chars().count() > max;
        if too_long(&self.title, MAX_TITLE) || too_long(&self.footer_note, MAX_NOTE) {
            return Err("tooLong");
        }
        let hex = |c: &str| c.strip_prefix('#').is_some_and(|h| h.len() == 6 && h.bytes().all(|b| b.is_ascii_hexdigit()));
        if self.colour.as_deref().is_some_and(|c| !hex(c)) {
            return Err("colour");
        }
        self.logo.as_deref().map_or(Ok(()), check_logo)
    }

    /// Takes the switched-off parts out of a design.
    pub fn apply(&self, template: &str) -> String {
        let switches = [("venue", self.venue), ("details", self.details), ("signatures", self.signatures), ("checkedBy", self.checked_by), ("footer", self.footer),
            ("category", self.category), ("event", self.event), ("round", self.round), ("room", self.room), ("time", self.time), ("judge", self.judge),
            ("judgeSignature", self.judge_signature), ("signDate", self.sign_date)];
        let out = remove_parts(template, &switches);
        match &self.colour {
            Some(c) => format!("{out}<style>.pr-edition,.pr-kind,.pr-meta dt{{color:{c}}}.pr-kind,.pr-meta,.pr-meta>div,.pr-table,.pr-marks th,.pr-sign{{border-color:{c}}}</style>"),
            None => out,
        }
    }
}

/// Splits a template into (text before, tag name) pairs and the text after the last tag.
fn parts(template: &str) -> (Vec<(&str, &str)>, &str) {
    let (mut out, mut rest) = (Vec::new(), template);
    while let Some(open) = rest.find("{{") {
        let Some(close) = rest[open + 2..].find("}}") else { break };
        out.push((&rest[..open], rest[open + 2..open + 2 + close].trim()));
        rest = &rest[open + 2 + close + 2..];
    }
    (out, rest)
}

/// Why an imported design cannot be used, as a message key.
/// Cuts out every part that is switched off: what sits between `<!--if:name-->` and `<!--/name-->`.
pub fn remove_parts(template: &str, switches: &[(&str, bool)]) -> String {
    switches.iter().filter(|s| !s.1).fold(template.to_string(), |mut out, (name, _)| {
        let (open, close) = (format!("<!--if:{name}-->"), format!("<!--/{name}-->"));
        while let Some(from) = out.find(&open) {
            let Some(length) = out[from..].find(&close) else { break };
            out.replace_range(from..from + length + close.len(), "");
        }
        out
    })
}

/// Designs are printed by the server, so nothing that runs or loads from elsewhere.
pub fn forbidden(template: &str) -> bool {
    let lower = template.to_ascii_lowercase();
    FORBIDDEN.iter().any(|f| lower.contains(f))
}

pub fn check(template: &str) -> Result<(), &'static str> {
    if template.len() > MAX_BYTES {
        return Err("tooBig");
    }
    if forbidden(template) {
        return Err("forbidden");
    }
    let (tags, _) = parts(template);
    if tags.iter().any(|(_, t)| !TAGS.contains(t)) {
        return Err("unknownTag");
    }
    if tags.iter().filter(|(_, t)| *t == TABLE).count() != 1 {
        return Err("needsTable");
    }
    Ok(())
}

/// Puts the values in. They must already be escaped; they are never read for tags again.
pub fn fill(template: &str, values: &[(&str, &str)]) -> String {
    let (tags, tail) = parts(template);
    let mut out = String::with_capacity(template.len() * 2);
    for (text, tag) in tags {
        out.push_str(text);
        out.push_str(values.iter().find(|v| v.0 == tag).map_or("", |v| v.1));
    }
    out.push_str(tail);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_default_passes_its_own_check() {
        assert_eq!(check(DEFAULT), Ok(()));
    }

    #[test]
    fn refuses_scripts_outside_loads_and_bad_tags() {
        for bad in ["<SCRIPT>x</script>{{marks_table}}", "<meta http-equiv=refresh>{{marks_table}}", "<style>@import 'x';</style>{{marks_table}}"] {
            assert_eq!(check(bad), Err("forbidden"), "{bad}");
        }
        assert_eq!(check("<h1>{{ evnt }}</h1>{{marks_table}}"), Err("unknownTag"));
        assert_eq!(check("<h1>{{event}}</h1>"), Err("needsTable"));
        assert_eq!(check("{{marks_table}}{{marks_table}}"), Err("needsTable"));
        assert_eq!(check(&"x".repeat(MAX_BYTES + 1)), Err("tooBig"));
    }

    #[test]
    fn switches_remove_their_part_and_keep_the_table() {
        let off = Options { venue: false, details: false, signatures: false, checked_by: false, footer: false, ..Options::default() };
        let out = off.apply(DEFAULT);
        assert!(!out.contains("pr-meta\"") && !out.contains("{{venue}}") && !out.contains("pr-sign\">") && !out.contains("{{footer_note}}"));
        assert_eq!(check(&out), Ok(()));
        let one = Options { room: false, sign_date: false, colour: Some("#0a7d33".into()), ..Options::default() }.apply(DEFAULT);
        assert!(!one.contains("{{label_room}}</dt>") && !one.contains("{{label_date}}</div>") && one.contains("{{label_time}}</dt>") && one.contains("color:#0a7d33"));
        assert_eq!(Options { colour: Some("red}</style>".into()), ..Options::default() }.check(), Err("colour"));
        assert_eq!(Options::default().apply(DEFAULT), DEFAULT);
    }

    #[test]
    fn options_are_checked_and_words_fall_back() {
        let logo = |l: &str| Options { logo: Some(l.into()), ..Options::default() }.check();
        assert_eq!(logo("data:image/png;base64,iVBOR="), Ok(()));
        assert_eq!(logo("data:image/png;base64,\"><script>"), Err("logoType"));
        assert_eq!(logo("https://x.test/a.png"), Err("logoType"));
        assert_eq!(Words { en: "Score sheet".into(), ta: String::new() }.get("ta"), "Score sheet");
    }

    #[test]
    fn fills_tags_once() {
        assert_eq!(fill("a {{ event }} b {{room}} {{marks_table}}!", &[("event", "{{room}}"), ("room", "R1"), ("marks_table", "T")]), "a {{room}} b R1 T!");
    }
}
