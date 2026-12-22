//! File side of the import wizard: parsing uploaded .csv/.xlsx (src/server/services/importFile.ts)
//! and writing the template / report workbooks (api/import/template and api/import/report routes).
use std::io::Cursor;

use calamine::{Data, Reader, Xlsx};
use rust_xlsxwriter::{Color, Format, FormatAlign, Workbook, XlsxError};
use serde_json::Value;
use sha2::{Digest, Sha256};

use crate::domain::import::types::{ImportField, IMPORT_FIELDS, REQUIRED_FIELDS};

pub const MAX_BYTES: usize = 10 * 1024 * 1024;
pub const MAX_ROWS: usize = 5000;

pub struct ParsedFile {
    pub file_hash: String,
    pub headers: Vec<String>,
    /// (1-based line in the parsed table, cells padded to header width)
    pub rows: Vec<(usize, Vec<String>)>,
}

// ───────────────────────── parsing ─────────────────────────

/// JS `String(number)` for the cases that matter in spreadsheets.
fn num_text(f: f64) -> String {
    if f.is_finite() && f.fract() == 0.0 && f.abs() < 1e21 { format!("{}", f as i128) } else { format!("{f}") }
}

fn cell_text(d: &Data) -> String {
    match d {
        Data::Empty | Data::Error(_) => String::new(),
        Data::String(s) | Data::DateTimeIso(s) | Data::DurationIso(s) => s.trim().to_string(),
        Data::Float(f) => num_text(*f),
        Data::Int(i) => i.to_string(),
        Data::Bool(b) => b.to_string(),
        Data::DateTime(dt) => dt.as_datetime().map(|d| d.format("%Y-%m-%d").to_string()).unwrap_or_default(),
    }
}

fn blank(cells: &[String]) -> bool {
    cells.iter().all(|c| c.is_empty())
}

/// Papa Parse style delimiter guess over the first lines of the text.
fn guess_delimiter(text: &str) -> u8 {
    let mut best: Option<(f64, f64)> = None; // (delta, avg)
    let mut chosen = b',';
    for d in [b',', b'\t', b'|', b';'] {
        let mut rdr = csv::ReaderBuilder::new().has_headers(false).flexible(true).delimiter(d).from_reader(text.as_bytes());
        let (mut delta, mut sum, mut n, mut prev) = (0f64, 0f64, 0f64, None::<f64>);
        for rec in rdr.records().take(10).flatten() {
            let c = rec.len() as f64;
            if let Some(p) = prev {
                delta += (c - p).abs();
            }
            prev = Some(c);
            sum += c;
            n += 1.0;
        }
        if n == 0.0 {
            continue;
        }
        let avg = sum / n;
        if best.is_none_or(|(bd, ba)| delta <= bd && avg > ba) && avg > 1.99 {
            best = Some((delta, avg));
            chosen = d;
        }
    }
    chosen
}

fn csv_table(buf: &[u8]) -> Result<Vec<Vec<String>>, ()> {
    let text = String::from_utf8_lossy(buf);
    let text = text.strip_prefix('\u{feff}').unwrap_or(&text);
    let mut rdr = csv::ReaderBuilder::new()
        .has_headers(false)
        .flexible(true)
        .delimiter(guess_delimiter(text))
        .from_reader(text.as_bytes());
    let mut table = Vec::new();
    for rec in rdr.records() {
        let rec = rec.map_err(|_| ())?;
        let cells: Vec<String> = rec.iter().map(|c| c.trim().to_string()).collect();
        if !blank(&cells) {
            table.push(cells); // skipEmptyLines: "greedy"
        }
    }
    Ok(table)
}

fn xlsx_table(buf: &[u8]) -> Result<Vec<Vec<String>>, ()> {
    let mut wb: Xlsx<_> = Xlsx::new(Cursor::new(buf.to_vec())).map_err(|_| ())?;
    let Some(range) = wb.worksheet_range_at(0) else { return Ok(Vec::new()) };
    let range = range.map_err(|_| ())?;
    let (Some(start), Some(end)) = (range.start(), range.end()) else { return Ok(Vec::new()) };
    let (rows, width) = (end.0 as usize + 1, end.1 as usize + 1);
    if rows > 100_000 || width > 500 {
        return Err(());
    }
    let mut table = vec![vec![String::new(); width]; rows];
    for (r, c, d) in range.cells() {
        table[start.0 as usize + r][start.1 as usize + c] = cell_text(d);
    }
    Ok(table)
}

pub fn parse_import_file(name: &str, buf: &[u8]) -> Result<ParsedFile, ()> {
    let file_hash = hex::encode(Sha256::digest(buf));
    let is_csv = name.to_lowercase().ends_with(".csv");
    let table = if is_csv { csv_table(buf)? } else { xlsx_table(buf)? };

    let Some(header_at) = table.iter().position(|r| !blank(r)) else {
        return Ok(ParsedFile { file_hash, headers: vec![], rows: vec![] });
    };
    let width = table.iter().map(Vec::len).max().unwrap_or(0);
    let pad = |r: &Vec<String>| (0..width).map(|i| r.get(i).cloned().unwrap_or_default()).collect::<Vec<_>>();
    let headers = pad(&table[header_at]);
    let rows = table
        .iter()
        .enumerate()
        .skip(header_at + 1)
        .filter(|(_, r)| !blank(r))
        .map(|(i, r)| (i + 1, pad(r)))
        .collect();
    Ok(ParsedFile { file_hash, headers, rows })
}

// ───────────────────────── labels (messages/{en,ta}/import.json) ─────────────────────────

struct Labels {
    fields: [&'static str; 14],
    sheet_participants: &'static str,
    sheet_reference: &'static str,
    sheet_notes: &'static str,
    notes: [&'static str; 5],
    sheet_summary: &'static str,
    sheet_rows: &'static str,
    file: &'static str,
    date: &'static str,
    total_rows: &'static str,
    outcome: [&'static str; 4], // CREATED, LINKED, SKIPPED, ERROR
    col: [&'static str; 6],     // row, name, outcome, indexNumber, personCode, reason
    reasons: [(&'static str, &'static str); 8],
}

const EN: Labels = Labels {
    fields: [
        "First name", "Last name", "First name (Tamil)", "Last name (Tamil)", "Date of birth", "School", "Grade",
        "Age category", "Competitions", "Phone", "Guardian name", "Guardian phone", "Email", "Address",
    ],
    sheet_participants: "Participants",
    sheet_reference: "Categories and competitions",
    sheet_notes: "How to fill",
    notes: [
        "Fill one row per participant. Columns marked * are required.",
        "Date of birth: dd/mm/yyyy or yyyy-mm-dd. Do not use two-digit years.",
        "Category: the code or name from the Categories and competitions sheet.",
        "Competitions: codes or names separated by semicolons, for example SPEECH; ESSAY. They must belong to the chosen category.",
        "Keep the header row. Delete nothing else on this sheet except your own rows.",
    ],
    sheet_summary: "Summary",
    sheet_rows: "Rows",
    file: "File",
    date: "Imported",
    total_rows: "Rows in file",
    outcome: ["Created", "Added to existing person", "Skipped", "Error"],
    col: ["Row", "Name", "Outcome", "Index number", "Person code", "Note"],
    reasons: [
        ("alreadyRegistered", "Already registered this year"),
        ("edition", "Edition is archived"),
        ("category", "Category not found"),
        ("competitions", "Competition not found in category"),
        ("personNotFound", "Person not found"),
        ("failed", "Could not be saved"),
        ("invalid", "Row did not pass validation"),
        ("referenceMissing", "The matching row was not imported"),
    ],
};

const TA: Labels = Labels {
    fields: [
        "முதல் பெயர்", "கடைசி பெயர்", "முதல் பெயர் (தமிழ்)", "கடைசி பெயர் (தமிழ்)", "பிறந்த திகதி", "பாடசாலை", "வகுப்பு",
        "வயதுப் பிரிவு", "போட்டிகள்", "தொலைபேசி", "பாதுகாவலர் பெயர்", "பாதுகாவலர் தொலைபேசி", "மின்னஞ்சல்", "முகவரி",
    ],
    sheet_participants: "பங்கேற்பாளர்கள்",
    sheet_reference: "பிரிவுகளும் போட்டிகளும்",
    sheet_notes: "நிரப்பும் முறை",
    notes: [
        "ஒரு பங்கேற்பாளருக்கு ஒரு வரிசை நிரப்பவும். * குறியிட்ட நெடுவரிசைகள் அவசியம்.",
        "பிறந்த திகதி: dd/mm/yyyy அல்லது yyyy-mm-dd. இரண்டு இலக்க ஆண்டுகளைப் பயன்படுத்த வேண்டாம்.",
        "பிரிவு: பிரிவுகளும் போட்டிகளும் தாளிலுள்ள குறியீடு அல்லது பெயர்.",
        "போட்டிகள்: குறியீடுகள் அல்லது பெயர்களை அரைப்புள்ளியால் பிரிக்கவும், எ.கா. SPEECH; ESSAY. அவை தேர்ந்தெடுத்த பிரிவில் இருக்க வேண்டும்.",
        "தலைப்பு வரிசையை வைத்திருங்கள். உங்கள் வரிசைகளைத் தவிர வேறு எதையும் நீக்க வேண்டாம்.",
    ],
    sheet_summary: "சுருக்கம்",
    sheet_rows: "வரிசைகள்",
    file: "கோப்பு",
    date: "இறக்குமதி நேரம்",
    total_rows: "கோப்பில் உள்ள வரிசைகள்",
    outcome: ["உருவாக்கப்பட்டது", "உள்ள நபருடன் சேர்க்கப்பட்டது", "தவிர்க்கப்பட்டது", "பிழை"],
    col: ["வரிசை", "பெயர்", "முடிவு", "குறியீட்டு எண்", "நபர் குறியீடு", "குறிப்பு"],
    reasons: [
        ("alreadyRegistered", "இந்த ஆண்டு ஏற்கெனவே பதிவு செய்யப்பட்டுள்ளார்"),
        ("edition", "பதிப்பு காப்பகப்படுத்தப்பட்டது"),
        ("category", "பிரிவு கிடைக்கவில்லை"),
        ("competitions", "பிரிவில் போட்டி கிடைக்கவில்லை"),
        ("personNotFound", "நபர் கிடைக்கவில்லை"),
        ("failed", "சேமிக்க முடியவில்லை"),
        ("invalid", "வரிசை சரிபார்ப்பில் தேறவில்லை"),
        ("referenceMissing", "பொருந்தும் வரிசை இறக்குமதி செய்யப்படவில்லை"),
    ],
};

fn field_idx(f: ImportField) -> usize {
    IMPORT_FIELDS.iter().position(|x| *x == f).unwrap_or(0)
}

// ───────────────────────── template ─────────────────────────

pub struct RefRow {
    pub category_code: String,
    pub category: String,
    pub competition_code: String,
    pub competition: String,
}

pub fn template_xlsx(reference: &[RefRow]) -> Result<Vec<u8>, XlsxError> {
    let mut wb = Workbook::new();
    let head = Format::new().set_bold().set_text_wrap().set_align(FormatAlign::VerticalCenter).set_background_color(Color::RGB(0xE8F0FE));
    let text_fmt = Format::new().set_num_format("@");

    let ws = wb.add_worksheet();
    ws.set_name(EN.sheet_participants)?;
    ws.set_row_height(0, 36)?;
    for (i, f) in IMPORT_FIELDS.iter().enumerate() {
        let star = if REQUIRED_FIELDS.contains(f) { " *" } else { "" };
        let header = format!("{}{star}\n{}{star}", EN.fields[field_idx(*f)], TA.fields[field_idx(*f)]);
        let width = if matches!(f, ImportField::Competitions | ImportField::Address) { 30 } else { 22 };
        let col = i as u16;
        ws.set_column_width(col, width)?;
        if matches!(f, ImportField::DateOfBirth | ImportField::Phone) {
            ws.set_column_format(col, &text_fmt)?;
        }
        ws.write_string_with_format(0, col, header, &head)?;
    }
    ws.set_freeze_panes(1, 0)?;

    let bold = Format::new().set_bold();
    let rf = wb.add_worksheet();
    rf.set_name(EN.sheet_reference)?;
    for (c, (h, w)) in [
        ("Category code / பிரிவு குறியீடு", 20),
        ("Category / பிரிவு", 30),
        ("Competition code / போட்டி குறியீடு", 24),
        ("Competition / போட்டி", 36),
    ]
    .iter()
    .enumerate()
    {
        rf.set_column_width(c as u16, *w)?;
        rf.write_string_with_format(0, c as u16, *h, &bold)?;
    }
    for (i, r) in reference.iter().enumerate() {
        let row = i as u32 + 1;
        rf.write_string(row, 0, &r.category_code)?;
        rf.write_string(row, 1, &r.category)?;
        rf.write_string(row, 2, &r.competition_code)?;
        rf.write_string(row, 3, &r.competition)?;
    }

    let notes = wb.add_worksheet();
    notes.set_name(EN.sheet_notes)?;
    notes.set_column_width(0, 100)?;
    let lines = EN.notes.iter().chain(std::iter::once(&"")).chain(TA.notes.iter());
    for (i, l) in lines.enumerate() {
        notes.write_string(i as u32, 0, *l)?;
    }
    wb.save_to_buffer()
}

// ───────────────────────── report ─────────────────────────

pub struct ReportInput<'a> {
    pub locale: &'a str,
    pub file_name: &'a str,
    pub created_at: &'a str, // "YYYY-MM-DD HH:MM"
    pub row_count: i32,
    pub rows: &'a [Value], // report.rows
}

pub fn report_xlsx(i: &ReportInput<'_>) -> Result<Vec<u8>, XlsxError> {
    let l = if i.locale == "ta" { &TA } else { &EN };
    let mut wb = Workbook::new();
    let bold = Format::new().set_bold();

    let sum = wb.add_worksheet();
    sum.set_name(l.sheet_summary)?;
    sum.set_column_width(0, 32)?;
    sum.set_column_width(1, 40)?;
    sum.set_column_format(0, &bold)?;
    let count = |o: &str| i.rows.iter().filter(|r| r.get("outcome").and_then(Value::as_str) == Some(o)).count() as f64;
    sum.write_string(0, 0, l.file)?;
    sum.write_string(0, 1, i.file_name)?;
    sum.write_string(1, 0, l.date)?;
    sum.write_string(1, 1, i.created_at)?;
    sum.write_string(2, 0, l.total_rows)?;
    sum.write_number(2, 1, i.row_count as f64)?;
    for (k, o) in ["CREATED", "LINKED", "SKIPPED", "ERROR"].iter().enumerate() {
        sum.write_string(3 + k as u32, 0, l.outcome[k])?;
        sum.write_number(3 + k as u32, 1, count(o))?;
    }

    let ws = wb.add_worksheet();
    ws.set_name(l.sheet_rows)?;
    for (c, (h, w)) in l.col.iter().zip([8, 30, 22, 16, 14, 44]).enumerate() {
        ws.set_column_width(c as u16, w)?;
        ws.write_string_with_format(0, c as u16, *h, &bold)?;
    }
    ws.set_freeze_panes(1, 0)?;
    let mut rows: Vec<&Value> = i.rows.iter().collect();
    rows.sort_by_key(|r| r.get("index").and_then(Value::as_i64).unwrap_or(0));
    let s = |r: &Value, k: &str| r.get(k).and_then(Value::as_str).unwrap_or("").to_string();
    for (n, r) in rows.iter().enumerate() {
        let row = n as u32 + 1;
        ws.write_number(row, 0, r.get("index").and_then(Value::as_f64).unwrap_or(0.0))?;
        ws.write_string(row, 1, s(r, "name"))?;
        let o = s(r, "outcome");
        let label = ["CREATED", "LINKED", "SKIPPED", "ERROR"].iter().position(|x| *x == o).map(|p| l.outcome[p]).unwrap_or("");
        ws.write_string(row, 2, label)?;
        ws.write_string(row, 3, s(r, "indexNumber"))?;
        ws.write_string(row, 4, s(r, "personCode"))?;
        let reason = s(r, "reason");
        let rl = l.reasons.iter().find(|(k, _)| *k == reason).map(|(_, v)| *v).unwrap_or("");
        ws.write_string(row, 5, rl)?;
    }
    wb.save_to_buffer()
}

/// `name.replace(/\.[^.]+$/, "").replace(/[^\w.-]+/g, "_").slice(0, 60) || "import"`
pub fn safe_file_stem(name: &str) -> String {
    let stem = match name.rfind('.') {
        Some(i) if i + 1 < name.len() => &name[..i],
        _ => name,
    };
    let mut out = String::new();
    let mut in_bad = false;
    for c in stem.chars() {
        if c.is_ascii_alphanumeric() || matches!(c, '_' | '.' | '-') {
            out.push(c);
            in_bad = false;
        } else if !in_bad {
            out.push('_');
            in_bad = true;
        }
    }
    let out: String = out.chars().take(60).collect();
    if out.is_empty() { "import".to_string() } else { out }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn csv_semicolon_bom_and_blank_lines() {
        let p = parse_import_file("a.csv", "\u{feff}First;Last\n\nAru;S\n;\nB;C\n".as_bytes()).unwrap();
        assert_eq!(p.headers, vec!["First", "Last"]);
        assert_eq!(p.rows.len(), 2);
        assert_eq!(p.rows[0], (2, vec!["Aru".to_string(), "S".to_string()]));
        assert_eq!(p.file_hash.len(), 64);
    }
    #[test]
    fn stems() {
        assert_eq!(safe_file_stem("My file (1).xlsx"), "My_file_1_");
        assert_eq!(safe_file_stem("தமிழ்.csv"), "_");
        assert_eq!(safe_file_stem(".csv"), "import");
    }
    #[test]
    fn workbooks_build() {
        assert!(template_xlsx(&[]).unwrap().starts_with(b"PK"));
        let rows = vec![serde_json::json!({"index": 3, "name": "A B", "outcome": "CREATED", "reason": "failed"})];
        let b = report_xlsx(&ReportInput { locale: "ta", file_name: "f.csv", created_at: "2026-01-01 10:00", row_count: 1, rows: &rows }).unwrap();
        assert!(b.starts_with(b"PK"));
    }
}
