//! The ready-made certificate and the choices made on top of it. The result is stored as the
//! template's HTML and CSS, so generation and preview treat it like any other template.
use super::{certificates::escape_html, sheet_template};
use serde::{Deserialize, Serialize};
use serde_json::Value;

pub const HTML: &str = include_str!("certificate_starter.html");
pub const CSS: &str = include_str!("certificate_starter.css");
const WORDS: &str = include_str!("certificate_words.json");
const MAX_HTML: usize = 100_000;

/// Every text of the certificate; an empty one means "use the usual wording".
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Wording {
    pub title: String,
    pub lead: String,
    pub body: String,
    pub signer1: String,
    pub signer2: String,
    pub date_label: String,
    pub serial_label: String,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Design {
    pub words: Wording,
    pub colour: Option<String>,
    pub logo: Option<String>,
    /// An imported design that replaces the ready-made one.
    pub custom_html: Option<String>,
    pub show_logo: bool,
    pub border: bool,
    pub corners: bool,
    pub school: bool,
    pub date: bool,
    pub sign1: bool,
    pub sign2: bool,
    pub verify: bool,
}

impl Default for Design {
    fn default() -> Self {
        Self { words: Wording::default(), colour: None, logo: None, custom_html: None, show_logo: true, border: true, corners: true, school: true, date: true, sign1: true, sign2: true, verify: true }
    }
}

/// The usual wording of one kind ("WINNER" / "PARTICIPATION") in one language.
pub fn usual_words(kind: &str, locale: &str) -> Wording {
    let all: Value = serde_json::from_str(WORDS).unwrap_or_default();
    serde_json::from_value(all[format!("{kind}.{locale}")].clone()).unwrap_or_default()
}

impl Design {
    pub fn check(&self) -> Result<(), &'static str> {
        let w = &self.words;
        let short = [&w.title, &w.lead, &w.signer1, &w.signer2, &w.date_label, &w.serial_label];
        if short.iter().any(|t| t.chars().count() > 120) || w.body.chars().count() > 600 {
            return Err("tooLong");
        }
        let hex = |c: &str| c.strip_prefix('#').is_some_and(|h| h.len() == 6 && h.bytes().all(|b| b.is_ascii_hexdigit()));
        if self.colour.as_deref().is_some_and(|c| !hex(c)) {
            return Err("colour");
        }
        if let Some(html) = &self.custom_html {
            if html.len() > MAX_HTML {
                return Err("tooBig");
            }
            if sheet_template::forbidden(html) {
                return Err("forbidden");
            }
        }
        self.logo.as_deref().map_or(Ok(()), sheet_template::check_logo)
    }

    /// The template's HTML and CSS.
    pub fn build(&self, kind: &str, locale: &str) -> (String, String) {
        let usual = usual_words(kind, locale);
        let pick = |own: &str, usual: &str| escape_html(if own.trim().is_empty() { usual } else { own.trim() });
        let body = pick(&self.words.body, &usual.body)
            .replace('\n', "<br>")
            .replace("{{competition.name}}", "<strong>{{competition.name}}</strong>")
            .replace("{{placeOrdinal}}", r#"<strong class="place">{{placeOrdinal}}</strong>"#);
        let name = if locale == "ta" { "{{participant.fullNameTa}}" } else { "{{participant.fullName}}" };
        let source = self.custom_html.as_deref().unwrap_or(HTML);
        let mut html = sheet_template::remove_parts(
            source,
            &[("logo", self.show_logo), ("border", self.border), ("corners", self.corners), ("school", self.school), ("date", self.date), ("sign1", self.sign1), ("sign2", self.sign2), ("verify", self.verify)],
        );
        // the how-to comment at the top is for the downloaded file only
        if let (Some(from), Some(to)) = (html.find("<!--\n"), html.find("\n-->\n")) {
            if from < to {
                html.replace_range(from..to + 5, "");
            }
        }
        for (tag, value) in [
            ("%lang%", escape_html(locale)),
            ("%name%", name.to_string()),
            ("%title%", pick(&self.words.title, &usual.title)),
            ("%lead%", pick(&self.words.lead, &usual.lead)),
            ("%signer1%", pick(&self.words.signer1, &usual.signer1)),
            ("%signer2%", pick(&self.words.signer2, &usual.signer2)),
            ("%dateLabel%", pick(&self.words.date_label, &usual.date_label)),
            ("%serialLabel%", pick(&self.words.serial_label, &usual.serial_label)),
            ("%body%", body),
        ] {
            html = html.replace(tag, &value);
        }
        if let Some(logo) = &self.logo {
            html = html.replace("{{logoUrl}}", logo);
        }
        let mut css = CSS.to_string();
        if let Some(c) = &self.colour {
            css.push_str(&format!(".cert .frame-outer,.cert .frame-inner,.cert .corner{{border-color:{c}}}.cert .corner::after,.cert .divider{{background:{c}}}.cert .org,.cert .title,.cert .place{{color:{c}}}.cert .name{{border-bottom-color:{c}}}\n"));
        }
        (html, css)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ready_made_certificates_have_their_words_and_no_leftovers() {
        for (kind, locale) in [("WINNER", "en"), ("PARTICIPATION", "en"), ("WINNER", "ta"), ("PARTICIPATION", "ta")] {
            let (html, _) = Design::default().build(kind, locale);
            assert!(!html.contains('%') && !html.contains("<!--\n"), "{kind} {locale}");
            assert!(html.contains(&usual_words(kind, locale).title) && html.contains("{{qrDataUrl}}"));
        }
    }

    #[test]
    fn choices_remove_parts_and_unsafe_designs_are_refused() {
        let d = Design { verify: false, sign2: false, words: Wording { title: "<b>Hi</b>".into(), ..Wording::default() }, ..Design::default() };
        let (html, _) = d.build("WINNER", "en");
        assert!(!html.contains("{{qrDataUrl}}") && !html.contains("Secretary") && html.contains("&lt;b&gt;Hi"));
        let bad = Design { custom_html: Some("<script>x</script>".into()), ..Design::default() };
        assert_eq!(bad.check(), Err("forbidden"));
    }
}
