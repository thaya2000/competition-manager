//! The mark sheet as an HTML design with `{{tags}}`. The marks table is always built by the app.

/// The design used until one is imported, and the file offered for download.
pub const DEFAULT: &str = include_str!("sheet_default.html");

const MAX_BYTES: usize = 500_000;
const TABLE: &str = "marks_table";
const TAGS: [&str; 20] = [
    "edition_name", "venue", "kind", "category", "event", "round", "room", "time", "judge", "judge_slot", TABLE,
    "label_category", "label_event", "label_round", "label_room", "label_time", "label_judge", "label_judge_signature", "label_checked_by", "label_date",
];
/// Anything that could run, load from elsewhere or send the page somewhere else.
const FORBIDDEN: [&str; 11] = ["<script", "<iframe", "<frame", "<object", "<embed", "<link", "<meta", "<base", "<form", "@import", "javascript:"];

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
pub fn check(template: &str) -> Result<(), &'static str> {
    if template.len() > MAX_BYTES {
        return Err("tooBig");
    }
    let lower = template.to_ascii_lowercase();
    if FORBIDDEN.iter().any(|f| lower.contains(f)) {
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
    fn fills_tags_once() {
        assert_eq!(fill("a {{ event }} b {{room}} {{marks_table}}!", &[("event", "{{room}}"), ("room", "R1"), ("marks_table", "T")]), "a {{room}} b R1 T!");
    }
}
