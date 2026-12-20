//! Port of `import/dates.ts`: lenient date parsing for imported files.

use chrono::{DateTime, Datelike, Duration, NaiveDate, Utc};

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum DateParse {
    Ok { iso: String },
    Failed,
}

impl DateParse {
    pub fn is_ok(&self) -> bool {
        matches!(self, DateParse::Ok { .. })
    }
}

fn build(y: i64, m: i64, d: i64) -> DateParse {
    if !(1000..=9999).contains(&y) || !(1..=12).contains(&m) || d < 1 {
        return DateParse::Failed;
    }
    // from_ymd_opt rejects impossible days (Feb 30, Apr 31, non-leap Feb 29).
    match NaiveDate::from_ymd_opt(y as i32, m as u32, u32::try_from(d).unwrap_or(0)) {
        Some(_) => DateParse::Ok { iso: format!("{y:04}-{m:02}-{d:02}") },
        None => DateParse::Failed,
    }
}

fn digits(s: &str, min: usize, max: usize) -> Option<i64> {
    if s.len() < min || s.len() > max || !s.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    s.parse().ok()
}

/// `^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$`
fn parse_iso(s: &str) -> Option<(i64, i64, i64)> {
    let mut it = s.splitn(3, '-');
    let y = digits(it.next()?, 4, 4)?;
    let m = digits(it.next()?, 1, 2)?;
    let rest = it.next()?;
    let dlen = rest.bytes().take_while(u8::is_ascii_digit).count().min(2);
    if dlen == 0 {
        return None;
    }
    let d: i64 = rest[..dlen].parse().ok()?;
    let tail = &rest[dlen..];
    if !tail.is_empty() {
        // optional time part: starts with 'T' or ' ' and `.*` (no line terminators)
        if !(tail.starts_with('T') || tail.starts_with(' ')) || tail.chars().any(|c| matches!(c, '\n' | '\r' | '\u{2028}' | '\u{2029}')) {
            return None;
        }
    }
    Some((y, m, d))
}

/// `^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$`
fn parse_dmy(s: &str) -> Option<(i64, i64, i64)> {
    let parts: Vec<&str> = s.split(['/', '.', '-']).collect();
    if parts.len() != 3 {
        return None;
    }
    Some((digits(parts[2], 4, 4)?, digits(parts[1], 1, 2)?, digits(parts[0], 1, 2)?))
}

/// `^\d{5}(\.\d+)?$`
fn parse_serial(s: &str) -> Option<i64> {
    let (int, frac) = match s.split_once('.') {
        Some((i, f)) => (i, Some(f)),
        None => (s, None),
    };
    if int.len() != 5 || !int.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    if let Some(f) = frac
        && (f.is_empty() || !f.bytes().all(|b| b.is_ascii_digit()))
    {
        return None;
    }
    int.parse().ok()
}

/// Accepts dd/mm/yyyy (also - or .), ISO yyyy-mm-dd (optionally with a time part) and Excel serial numbers.
pub fn parse_date(input: &str) -> DateParse {
    let s = input.trim();
    if s.is_empty() {
        return DateParse::Failed;
    }
    if let Some((y, m, d)) = parse_iso(s) {
        return build(y, m, d);
    }
    if let Some((y, m, d)) = parse_dmy(s) {
        return build(y, m, d);
    }
    if let Some(serial) = parse_serial(s) {
        let epoch = NaiveDate::from_ymd_opt(1899, 12, 30).expect("valid epoch");
        return match epoch.checked_add_signed(Duration::days(serial)) {
            Some(dt) => build(dt.year() as i64, dt.month() as i64, dt.day() as i64),
            None => DateParse::Failed,
        };
    }
    DateParse::Failed
}

/// ISO date (UTC) of the given instant.
pub fn today_iso(now: DateTime<Utc>) -> String {
    now.format("%Y-%m-%d").to_string()
}

/// ISO date (UTC) of the current moment; kept separate so tests can pass a fixed "today" instead.
pub fn today_iso_now() -> String {
    today_iso(Utc::now())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ok(iso: &str) -> DateParse {
        DateParse::Ok { iso: iso.into() }
    }

    #[test]
    fn parses_iso_and_dd_mm_yyyy() {
        assert_eq!(parse_date("2014-03-12"), ok("2014-03-12"));
        assert_eq!(parse_date("15/04/2014"), ok("2014-04-15"));
        assert_eq!(parse_date("5-4-2014"), ok("2014-04-05"));
        assert_eq!(parse_date("2014-03-12T00:00:00.000Z"), ok("2014-03-12"));
    }
    #[test]
    fn parses_excel_serials() {
        assert_eq!(parse_date("41710"), ok("2014-03-12"));
    }
    #[test]
    fn rejects_impossible_dates() {
        assert!(!parse_date("2014-02-30").is_ok());
        assert!(!parse_date("31/04/2014").is_ok());
        assert!(!parse_date("13/13/2014").is_ok());
        assert!(!parse_date("tomorrow").is_ok());
        assert!(!parse_date("").is_ok());
    }
    #[test]
    fn accepts_leap_day_only_in_leap_years() {
        assert!(parse_date("29/02/2012").is_ok());
        assert!(!parse_date("29/02/2013").is_ok());
    }
    #[test]
    fn today_iso_formats_utc_date() {
        let now = DateTime::parse_from_rfc3339("2026-06-01T23:59:59Z").unwrap().with_timezone(&Utc);
        assert_eq!(today_iso(now), "2026-06-01");
    }
}
