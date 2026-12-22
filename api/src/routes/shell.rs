//! Header actions (server/actions/shell.ts) and the two remaining exports (app/api/export/{counts,everything}).
use std::collections::HashMap;

use axum::{
    Json, Router,
    body::Bytes,
    extract::{Path, Query, State},
    http::{HeaderMap, StatusCode, header},
    response::{IntoResponse, Response},
    routing::{get, post},
};
use axum_extra::extract::cookie::{Cookie, CookieJar, SameSite};
use chrono::Utc;
use rust_xlsxwriter::{ExcelDateTime, Format, Workbook, Worksheet, XlsxError};
use serde_json::{Value, json};

use super::{
    AppState,
    guard::csrf_guarded,
    planning::{actor, counts_of, key_err, locale_of, not_found},
    seating::current_edition,
};
use crate::{
    audit::{self, AuditEntry},
    auth::{permissions::Action, session::{self, AuthUser}},
    error::ApiError,
    http::ok,
};

pub fn routes() -> Router<AppState> {
    csrf_guarded(
        Router::new()
            .route("/api/shell/set-locale", post(set_locale))
            .route("/api/shell/editions/{id}/set-edition", post(set_edition))
            .route("/api/shell/logout", post(super::auth::logout))
            .route("/api/export/counts", get(export_counts))
            .route("/api/export/everything", get(export_everything)),
    )
}

/// Readable by the frontend and kept for a year, like the Next.js cookies.
fn preference(name: &'static str, value: String) -> Cookie<'static> {
    Cookie::build((name, value)).path("/").same_site(SameSite::Lax).max_age(time::Duration::days(365)).build()
}

async fn set_locale(State(s): State<AppState>, headers: HeaderMap, jar: CookieJar, body: Bytes) -> Result<Response, ApiError> {
    let body: Value = serde_json::from_slice(&body).unwrap_or_default();
    let locale = if body["locale"] == "ta" { "ta" } else { "en" };
    if let Some(user) = session::load(&headers, &s).await? {
        sqlx::query(r#"UPDATE "User" SET locale = $2 WHERE id = $1"#).bind(user.id).bind(locale).execute(&s.db).await?;
    }
    Ok((jar.add(preference("cm_locale", locale.into())), ok()).into_response())
}

async fn set_edition(_user: AuthUser, State(s): State<AppState>, jar: CookieJar, Path(id): Path<String>) -> Result<Response, ApiError> {
    let found: Option<String> = sqlx::query_scalar(r#"SELECT id FROM "Edition" WHERE id = $1"#).bind(&id).fetch_optional(&s.db).await?;
    Ok(match found {
        Some(id) => (jar.add(preference("cm_edition", id)), Json(json!({ "ok": true }))).into_response(),
        None => not_found(),
    })
}

fn xlsx(name: String, book: Result<Vec<u8>, XlsxError>) -> Response {
    match book {
        Ok(bytes) => (
            [
                (header::CONTENT_TYPE, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet".to_string()),
                (header::CONTENT_DISPOSITION, format!("attachment; filename=\"{name}\"")),
                (header::CACHE_CONTROL, "no-store".to_string()),
            ],
            bytes,
        )
            .into_response(),
        Err(e) => {
            tracing::error!(error = %e, "export failed");
            key_err(StatusCode::INTERNAL_SERVER_ERROR, "exportFailed")
        }
    }
}

fn counts_book(m: &Value, messages: &Value) -> Result<Vec<u8>, XlsxError> {
    let t = |k: &str| messages["counts"][k].as_str().unwrap_or_default().to_string();
    let text = |v: &Value| v.as_str().unwrap_or_default().to_string();
    let columns = m["columns"].as_array().cloned().unwrap_or_default();
    let rows = m["rows"].as_array().cloned().unwrap_or_default();
    let bold = Format::new().set_bold();
    let mut wb = Workbook::new();
    let ws = wb.add_worksheet();
    ws.set_name(t("sheet"))?;
    let last = columns.len() as u16 + 1;
    let foot = rows.len() as u32 + 1;
    ws.write_with_format(0, 0, t("category"), &bold)?;
    ws.write_with_format(0, last, t("total"), &bold)?;
    ws.write_with_format(foot, 0, t("total"), &bold)?;
    for (i, col) in columns.iter().enumerate() {
        let c = i as u16 + 1;
        let code = text(&col["code"]);
        ws.write_with_format(0, c, text(&col["name"]), &bold)?;
        ws.write_with_format(foot, c, m["colTotals"][&code].as_f64().unwrap_or(0.0), &bold)?;
        for (j, row) in rows.iter().enumerate() {
            if let Some(n) = row["cells"][&code]["count"].as_f64() {
                ws.write(j as u32 + 1, c, n)?;
            }
        }
    }
    for (j, row) in rows.iter().enumerate() {
        ws.write(j as u32 + 1, 0, text(&row["name"]))?;
        ws.write(j as u32 + 1, last, row["total"].as_f64().unwrap_or(0.0))?;
    }
    ws.write_with_format(foot, last, m["grandTotal"].as_f64().unwrap_or(0.0), &bold)?;
    ws.set_column_width(0, 28)?;
    for c in 1..=last {
        ws.set_column_width(c, 16)?;
    }
    ws.set_freeze_panes(1, 1)?;
    wb.save_to_buffer()
}

async fn export_counts(user: AuthUser, State(s): State<AppState>, jar: CookieJar, Query(q): Query<HashMap<String, String>>) -> Result<Response, ApiError> {
    static EN: &str = include_str!("../../../messages/en/planning.json");
    static TA: &str = include_str!("../../../messages/ta/planning.json");
    user.require(Action::PlanningManage)?;
    let mut c = s.db.acquire().await?;
    let Some(edition) = current_edition(&mut c, &jar).await? else { return Ok(key_err(StatusCode::NOT_FOUND, "noEdition")) };
    let year: i32 = sqlx::query_scalar(r#"SELECT year FROM "Edition" WHERE id = $1"#).bind(&edition).fetch_one(&mut *c).await?;
    drop(c);
    let locale = locale_of(&q, &jar);
    let Some(matrix) = counts_of(&s.db, &edition, locale).await? else { return Ok(not_found()) };
    let messages: Value = serde_json::from_str(if locale == "ta" { TA } else { EN }).expect("planning.json");
    Ok(xlsx(format!("counts-{year}.xlsx"), counts_book(&matrix, &messages)))
}

/// Sheet name, and the rows of that table belonging to the edition in `$1`.
const TABLES: [(&str, &str, &str); 24] = [
    ("Edition", "Edition", "id = $1"),
    ("AgeCategories", "AgeCategory", r#""editionId" = $1"#),
    ("Competitions", "Competition", r#""ageCategoryId" IN (SELECT id FROM "AgeCategory" WHERE "editionId" = $1)"#),
    ("MarkingSchemes", "MarkingScheme", r#""editionId" = $1"#),
    ("Criteria", "Criterion", r#""schemeId" IN (SELECT id FROM "MarkingScheme" WHERE "editionId" = $1)"#),
    ("People", "Person", r#"id IN (SELECT "personId" FROM "Entry" WHERE "editionId" = $1)"#),
    ("Entries", "Entry", r#""editionId" = $1"#),
    ("Participations", "Participation", r#""entryId" IN (SELECT id FROM "Entry" WHERE "editionId" = $1)"#),
    ("ImportBatches", "ImportBatch", r#""editionId" = $1"#),
    ("Rooms", "Room", r#""editionId" = $1"#),
    ("RoomBlocks", "RoomBlock", r#""roomId" IN (SELECT id FROM "Room" WHERE "editionId" = $1)"#),
    ("Rounds", "Round", r#"id IN (SELECT id FROM rounds)"#),
    ("RoundSeats", "RoundSeat", r#""roundId" IN (SELECT id FROM rounds)"#),
    ("Judges", "Judge", r#""editionId" = $1"#),
    ("JudgeAssignments", "JudgeAssignment", r#""roundId" IN (SELECT id FROM rounds)"#),
    ("MarkSheets", "MarkSheet", r#""roundId" IN (SELECT id FROM rounds)"#),
    ("Marks", "Mark", r#""sheetId" IN (SELECT id FROM "MarkSheet" WHERE "roundId" IN (SELECT id FROM rounds))"#),
    ("RoundResults", "RoundResult", r#""seatId" IN (SELECT id FROM "RoundSeat" WHERE "roundId" IN (SELECT id FROM rounds))"#),
    ("Awards", "Award", r#""participationId" IN (SELECT p.id FROM "Participation" p JOIN "Entry" n ON n.id = p."entryId" WHERE n."editionId" = $1)"#),
    ("CertificateTemplates", "CertificateTemplate", r#""editionId" = $1"#),
    ("CertificateBatches", "CertificateBatch", r#""editionId" = $1"#),
    ("Certificates", "Certificate", r#""entryId" IN (SELECT id FROM "Entry" WHERE "editionId" = $1)"#),
    ("IndexCounters", "IndexCounter", r#""editionId" = $1"#),
    ("AuditLog", "AuditLog", r#""editionId" = $1"#),
];

/// Columns that must never leave the database.
const SECRET: [&str; 3] = ["passwordHash", "codeHash", "linkTokenHash"];

struct Table {
    name: &'static str,
    /// (column, is a date or timestamp)
    columns: Vec<(String, bool)>,
    rows: Vec<Value>,
}

fn write_cell(ws: &mut Worksheet, row: u32, col: u16, v: &Value, date: bool, format: &Format) -> Result<(), XlsxError> {
    match v {
        Value::Null => {}
        Value::Bool(b) => {
            ws.write(row, col, *b)?;
        }
        Value::Number(n) => {
            ws.write(row, col, n.as_f64().unwrap_or_default())?;
        }
        Value::String(s) => match ExcelDateTime::parse_from_str(s).ok().filter(|_| date) {
            Some(d) => {
                ws.write_with_format(row, col, &d, format)?;
            }
            // Excel's cell limit is 32767 characters.
            None => {
                ws.write_string(row, col, s.chars().take(32_000).collect::<String>())?;
            }
        },
        other => {
            ws.write_string(row, col, other.to_string().chars().take(32_000).collect::<String>())?;
        }
    }
    Ok(())
}

fn everything_book(tables: &[Table]) -> Result<Vec<u8>, XlsxError> {
    let bold = Format::new().set_bold();
    let date = Format::new().set_num_format("yyyy-mm-dd hh:mm");
    let mut wb = Workbook::new();
    for t in tables {
        let ws = wb.add_worksheet();
        ws.set_name(t.name)?;
        for (col, (name, _)) in t.columns.iter().enumerate() {
            ws.write_with_format(0, col as u16, name, &bold)?;
            ws.set_column_width(col as u16, (name.len() + 4).clamp(12, 40) as u32)?;
        }
        for (i, row) in t.rows.iter().enumerate() {
            for (col, (name, is_date)) in t.columns.iter().enumerate() {
                write_cell(ws, i as u32 + 1, col as u16, &row[name], *is_date, &date)?;
            }
        }
        ws.set_freeze_panes(1, 0)?;
    }
    wb.save_to_buffer()
}

async fn export_everything(user: AuthUser, State(s): State<AppState>, Query(q): Query<HashMap<String, String>>) -> Result<Response, ApiError> {
    user.require(Action::UsersManage)?;
    let mut tx = s.db.begin().await?;
    let edition: Option<(String, i32)> = match q.get("edition") {
        Some(id) => sqlx::query_as(r#"SELECT id, year FROM "Edition" WHERE id = $1"#).bind(id).fetch_optional(&mut *tx).await?,
        None => sqlx::query_as(r#"SELECT id, year FROM "Edition" WHERE status::text <> 'ARCHIVED' ORDER BY year DESC LIMIT 1"#).fetch_optional(&mut *tx).await?,
    };
    let Some((edition, year)) = edition else { return Ok(key_err(StatusCode::NOT_FOUND, "noEdition")) };

    let mut tables = Vec::new();
    for (name, table, filter) in TABLES {
        let columns: Vec<(String, bool)> = sqlx::query_as::<_, (String, String)>(
            "SELECT column_name::text, data_type::text FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = $1 ORDER BY ordinal_position",
        )
        .bind(table)
        .fetch_all(&mut *tx)
        .await?
        .into_iter()
        .filter(|(c, _)| !SECRET.contains(&c.as_str()))
        .map(|(c, kind)| (c, kind.starts_with("timestamp") || kind == "date"))
        .collect();
        let order = if table == "AuditLog" { "ORDER BY x.at" } else { "" };
        let sql = format!(
            r#"WITH rounds AS (SELECT r.id FROM "Round" r JOIN "Competition" k ON k.id = r."competitionId"
                 JOIN "AgeCategory" a ON a.id = k."ageCategoryId" WHERE a."editionId" = $1)
               SELECT to_jsonb(x) - $2::text[] FROM "{table}" x WHERE {filter} {order}"#
        );
        let rows: Vec<Value> = sqlx::query_scalar(sqlx::AssertSqlSafe(sql)).bind(&edition).bind(SECRET.map(String::from).to_vec()).fetch_all(&mut *tx).await?;
        tables.push(Table { name, columns, rows });
    }

    let after = json!({ "tables": tables.len(), "rows": tables.iter().map(|t| t.rows.len()).sum::<usize>() });
    audit::write(
        &mut tx,
        AuditEntry { actor: actor(&user), action: "export.everything", entity_type: "Edition", entity_id: &edition, edition_id: Some(&edition), before: None, after: Some(after), reason: None, ip: None },
    )
    .await?;
    tx.commit().await?;
    let stamp = Utc::now().format("%Y-%m-%d");
    Ok(xlsx(format!("competition-{year}-export-{stamp}.xlsx"), everything_book(&tables)))
}
