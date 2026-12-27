//! Edition lifecycle, edition settings and the setup read queries.
//! Ports src/server/actions/edition.ts, src/server/actions/settings.ts and src/server/queries/setup.ts.
use std::collections::HashMap;

use axum::{
    Json, Router,
    body::Bytes,
    extract::{DefaultBodyLimit, Path, Query, State},
    http::{HeaderMap, header::CONTENT_TYPE},
    routing::{get, post},
};
use chrono::NaiveDate;
use serde::Serialize;
use serde_json::{Value, json};
use sqlx::{FromRow, PgConnection};

use super::{AppState, guard::csrf_guarded};
use crate::{
    audit::{self, Actor, AuditEntry},
    auth::{permissions::Action, session::AuthUser},
    domain::{edition_status::can_transition, locks::{SettingsLocks, settings_locks}, index_number::validate_index_pattern},
    error::ApiError,
    http::{new_id, ok, ok_id},
};

type Fields = HashMap<String, String>;

pub fn routes() -> Router<AppState> {
    // Multipart bodies carry a logo of up to 2 MiB; axum's default limit is exactly 2 MiB.
    let upload = DefaultBodyLimit::max(3 * 1024 * 1024);
    csrf_guarded(
        Router::new()
            .route("/api/edition/create-edition", post(create_edition).layer(upload.clone()))
            .route("/api/edition/{id}/update-edition", post(update_edition).layer(upload))
            .route("/api/edition/{id}/set-edition-status", post(set_edition_status))
            .route("/api/edition/clone-into-edition", post(clone_into_edition))
            .route("/api/settings/{editionId}/update-settings", post(update_settings))
            .route("/api/settings/{editionId}/locks", get(get_locks))
            .route("/api/setup/get-edition", get(get_edition))
            .route("/api/setup/get-category-tree", get(get_category_tree))
            .route("/api/setup/list-scheme-options", get(list_scheme_options))
            .route("/api/setup/list-rooms", get(list_rooms))
            .route("/api/setup/list-clone-sources", get(list_clone_sources)),
    )
}

// ---------------------------------------------------------------- shared

/// Columns of an `Edition` as the API shows them (dates as YYYY-MM-DD, timestamps as ISO-8601 UTC).
pub const EDITION_COLS: &str = r#""Edition".id, "Edition".year, "Edition".name, "Edition"."nameTa" AS name_ta,
  "Edition".status::text AS status, "Edition"."startDate"::text AS start_date, "Edition"."endDate"::text AS end_date,
  "Edition".venue, "Edition"."indexPattern" AS index_pattern, "Edition"."sequenceScope"::text AS sequence_scope,
  "Edition"."rankingMode"::text AS ranking_mode, "Edition"."formatThreshold" AS format_threshold,
  "Edition"."participationCertsForAbsent" AS participation_certs_for_absent,
  "Edition"."publicResultsEnabled" AS public_results_enabled, "Edition"."logoUrl" AS logo_url, "Edition"."avatarUrl" AS avatar_url,
  "Edition"."memorialText" AS memorial_text, "Edition"."memorialTextTa" AS memorial_text_ta,
  to_char("Edition"."createdAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS created_at,
  to_char("Edition"."updatedAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS updated_at"#;

#[derive(Serialize, FromRow, Clone)]
#[serde(rename_all = "camelCase")]
pub struct EditionRow {
    pub id: String,
    pub year: i32,
    pub name: String,
    pub name_ta: Option<String>,
    pub status: String,
    pub start_date: Option<String>,
    pub end_date: Option<String>,
    pub venue: Option<String>,
    pub index_pattern: String,
    pub sequence_scope: String,
    pub ranking_mode: String,
    pub format_threshold: i32,
    pub participation_certs_for_absent: bool,
    pub public_results_enabled: bool,
    pub logo_url: Option<String>,
    pub avatar_url: Option<String>,
    pub memorial_text: Option<String>,
    pub memorial_text_ta: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

const NOW_UTC: &str = "(now() AT TIME ZONE 'UTC')";

async fn fetch_edition(c: &mut PgConnection, id: &str) -> Result<Option<EditionRow>, sqlx::Error> {
    let sql = format!(r#"SELECT {EDITION_COLS} FROM "Edition" WHERE id = $1"#);
    sqlx::query_as(sqlx::AssertSqlSafe(sql)).bind(id).fetch_optional(c).await
}

fn actor(u: &AuthUser) -> Actor {
    Actor { kind: "user", id: Some(u.id.clone()), name: Some(u.name.clone()) }
}

fn invalid_with(key: &str, msg: &str) -> ApiError {
    ApiError::Invalid(HashMap::from([(key.to_string(), msg.to_string())]))
}

fn js_len(s: &str) -> usize {
    s.encode_utf16().count()
}

/// `optText(max)` of schemas.ts: trimmed, empty -> None, longer than `max` -> error.
fn opt_text(fields: &Fields, key: &str, max: usize, errs: &mut Fields) -> Option<String> {
    let v = fields.get(key).map(|s| s.trim()).filter(|s| !s.is_empty())?;
    if js_len(v) > max {
        errs.entry(key.into()).or_insert_with(|| "invalid".into());
        return None;
    }
    Some(v.to_string())
}

/// `optDate`: empty/missing -> None, `YYYY-MM-DD` -> date, anything else -> error.
fn opt_date(fields: &Fields, key: &str, errs: &mut Fields) -> Option<NaiveDate> {
    let v = fields.get(key).filter(|s| !s.is_empty())?;
    let ok = v.len() == 10 && v.as_bytes()[4] == b'-' && v.as_bytes()[7] == b'-';
    match ok.then(|| NaiveDate::parse_from_str(v, "%Y-%m-%d").ok()).flatten() {
        Some(d) => Some(d),
        None => {
            errs.entry(key.into()).or_insert_with(|| "invalid".into());
            None
        }
    }
}

/// JS `Number(s)` restricted to what `z.coerce.number().int()` could accept.
fn coerce_int(s: &str) -> Option<i64> {
    let t = s.trim();
    let n = if t.is_empty() { 0.0 } else { t.parse::<f64>().ok()? };
    (n.is_finite() && n.fract() == 0.0 && n.abs() < 1e15).then_some(n as i64)
}

struct Basics {
    year: i32,
    name: String,
    name_ta: Option<String>,
    start_date: Option<NaiveDate>,
    end_date: Option<NaiveDate>,
    venue: Option<String>,
    memorial_text: Option<String>,
    memorial_text_ta: Option<String>,
}

/// `editionBasicsSchema`; errors are keyed by field with the same message keys as `fieldErrors()`.
fn parse_basics(f: &Fields) -> Result<Basics, ApiError> {
    let mut errs = Fields::new();
    let year = f.get("year").and_then(|s| coerce_int(s)).filter(|y| (2000..=2100).contains(y));
    if year.is_none() {
        errs.insert("year".into(), "invalid".into());
    }
    let name = f.get("name").map(|s| s.trim().to_string()).unwrap_or_default();
    if name.is_empty() || js_len(&name) > 120 {
        errs.insert("name".into(), "invalid".into());
    }
    let name_ta = opt_text(f, "nameTa", 120, &mut errs);
    let start_date = opt_date(f, "startDate", &mut errs);
    let end_date = opt_date(f, "endDate", &mut errs);
    let venue = opt_text(f, "venue", 200, &mut errs);
    let memorial_text = opt_text(f, "memorialText", 300, &mut errs);
    let memorial_text_ta = opt_text(f, "memorialTextTa", 300, &mut errs);
    // The refinement only runs when every field parsed.
    if errs.is_empty() && matches!((start_date, end_date), (Some(s), Some(e)) if e < s) {
        errs.insert("endDate".into(), "dateOrder".into());
    }
    if !errs.is_empty() {
        return Err(ApiError::Invalid(errs));
    }
    Ok(Basics { year: year.unwrap() as i32, name, name_ta, start_date, end_date, venue, memorial_text, memorial_text_ta })
}

// ---------------------------------------------------------------- multipart

pub struct Part {
    pub name: String,
    pub filename: Option<String>,
    pub content_type: Option<String>,
    pub data: Vec<u8>,
}

fn find(hay: &[u8], needle: &[u8], from: usize) -> Option<usize> {
    if needle.is_empty() || hay.len() < needle.len() || from > hay.len() - needle.len() {
        return None;
    }
    (from..=hay.len() - needle.len()).find(|&i| &hay[i..i + needle.len()] == needle)
}

fn header_param(value: &str, key: &str) -> Option<String> {
    let pat = format!("{key}=");
    let mut rest = value;
    while let Some(i) = rest.find(&pat) {
        let before_ok = i == 0 || matches!(rest.as_bytes()[i - 1], b' ' | b';' | b'\t');
        let after = &rest[i + pat.len()..];
        if before_ok {
            return Some(if let Some(q) = after.strip_prefix('"') {
                q.split('"').next().unwrap_or("").to_string()
            } else {
                after.split(';').next().unwrap_or("").trim().to_string()
            });
        }
        rest = after;
    }
    None
}

/// Minimal RFC 7578 parser (the `multipart` feature of axum is not enabled in this project).
pub fn parse_multipart(content_type: &str, body: &[u8]) -> Option<Vec<Part>> {
    if !content_type.to_ascii_lowercase().starts_with("multipart/form-data") {
        return None;
    }
    let boundary = header_param(content_type, "boundary").filter(|b| !b.is_empty())?;
    let delim = format!("--{boundary}").into_bytes();
    let mut parts = Vec::new();
    let mut pos = find(body, &delim, 0)?;
    loop {
        pos += delim.len();
        if body[pos..].starts_with(b"--") {
            break;
        }
        // skip the CRLF after the boundary line
        pos = pos + if body[pos..].starts_with(b"\r\n") { 2 } else { 0 };
        let head_end = find(body, b"\r\n\r\n", pos)?;
        let head = String::from_utf8_lossy(&body[pos..head_end]).to_string();
        let data_start = head_end + 4;
        let next = find(body, &[b"\r\n".as_slice(), &delim].concat(), data_start)?;
        let (mut name, mut filename, mut ctype) = (None, None, None);
        for line in head.split("\r\n") {
            let Some((k, v)) = line.split_once(':') else { continue };
            match k.trim().to_ascii_lowercase().as_str() {
                "content-disposition" => {
                    name = header_param(v, "name");
                    filename = header_param(v, "filename");
                }
                "content-type" => ctype = Some(v.trim().to_string()),
                _ => {}
            }
        }
        if let Some(name) = name {
            parts.push(Part { name, filename, content_type: ctype, data: body[data_start..next].to_vec() });
        }
        pos = next + 2;
    }
    Some(parts)
}

/// Text fields of a form (file parts are ignored, like `raw()` in edition.ts).
fn text_fields(parts: &[Part]) -> Fields {
    parts
        .iter()
        .filter(|p| p.filename.is_none())
        .map(|p| (p.name.clone(), String::from_utf8_lossy(&p.data).to_string()))
        .collect()
}

fn form(headers: &HeaderMap, body: &Bytes) -> Result<Vec<Part>, ApiError> {
    let ct = headers.get(CONTENT_TYPE).and_then(|v| v.to_str().ok()).unwrap_or("");
    parse_multipart(ct, body).ok_or(ApiError::BadRequest("badRequest"))
}

// ---------------------------------------------------------------- logo

const LOGO_MAX: usize = 2 * 1024 * 1024;

fn logo_ext(mime: &str) -> Option<&'static str> {
    Some(match mime {
        "image/png" => "png",
        "image/jpeg" => "jpg",
        "image/webp" => "webp",
        "image/svg+xml" => "svg",
        _ => return None,
    })
}

fn sniff_image(b: &[u8]) -> Option<&'static str> {
    if b.starts_with(&[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) {
        return Some("image/png");
    }
    if b.starts_with(&[0xff, 0xd8, 0xff]) {
        return Some("image/jpeg");
    }
    if b.len() >= 12 && &b[0..4] == b"RIFF" && &b[8..12] == b"WEBP" {
        return Some("image/webp");
    }
    let head = String::from_utf8_lossy(&b[..b.len().min(2048)]).trim_start().to_lowercase();
    if (head.starts_with("<?xml") || head.starts_with("<svg")) && head.contains("<svg") {
        return Some("image/svg+xml");
    }
    None
}

fn svg_is_inert(svg: &str) -> bool {
    let s = svg.to_lowercase();
    if ["<script", "<foreignobject", "javascript:", "<iframe", "<embed", "<object"].iter().any(|k| s.contains(k)) {
        return false;
    }
    // `\son[a-z]+\s*=`
    let b = s.as_bytes();
    for i in 0..b.len().saturating_sub(3) {
        if b[i].is_ascii_whitespace() && b[i + 1] == b'o' && b[i + 2] == b'n' {
            let mut j = i + 3;
            while j < b.len() && b[j].is_ascii_lowercase() {
                j += 1;
            }
            if j > i + 3 {
                while j < b.len() && b[j].is_ascii_whitespace() {
                    j += 1;
                }
                if j < b.len() && b[j] == b'=' {
                    return false;
                }
            }
        }
    }
    true
}

pub(super) fn image_matches(b: &[u8], declared: &str) -> bool {
    match sniff_image(b) {
        Some(kind) if kind == declared => kind != "image/svg+xml" || svg_is_inert(&String::from_utf8_lossy(b)),
        _ => false,
    }
}

/// Saves an uploaded picture (`logo` or `avatar`): Ok(None) when no file was sent; Err(key) is that field's error.
async fn store_image(parts: &[Part], field: &str) -> Result<Option<String>, &'static str> {
    let Some(f) = parts.iter().find(|p| p.name == field && p.filename.is_some()) else { return Ok(None) };
    if f.data.is_empty() {
        return Ok(None);
    }
    let mime = f.content_type.as_deref().unwrap_or("").split(';').next().unwrap_or("").trim().to_ascii_lowercase();
    let Some(ext) = logo_ext(&mime) else { return Err("logoType") };
    if f.data.len() > LOGO_MAX {
        return Err("logoSize");
    }
    if !image_matches(&f.data, &mime) {
        return Err("logoType");
    }
    // Same layout as the Next.js local storage: <cwd>/public/uploads/logos/<id>-logo.<ext>, served as /uploads/...
    let rel = format!("uploads/logos/{}-{field}.{ext}", new_id());
    let abs = std::path::Path::new("public").join(&rel);
    if let Some(dir) = abs.parent() {
        tokio::fs::create_dir_all(dir).await.map_err(|_| "logoType")?;
    }
    tokio::fs::write(&abs, &f.data).await.map_err(|_| "logoType")?;
    Ok(Some(format!("/{rel}")))
}

// ---------------------------------------------------------------- edition actions

pub async fn create_edition(
    user: AuthUser,
    State(s): State<AppState>,
    headers: HeaderMap,
    body: Bytes,
) -> Result<Json<Value>, ApiError> {
    user.require(Action::SetupManage)?;
    let parts = form(&headers, &body)?;
    let fields = text_fields(&parts);
    let b = parse_basics(&fields)?;
    // The wizard saves once, at the end: what to copy and the chosen settings arrive with the basics.
    let extra = |k: &str| fields.get(k).map(|v| serde_json::from_str::<Value>(v).map_err(|_| ApiError::BadRequest("badRequest"))).transpose();
    let settings = extra("settings")?.map(|v| parse_settings(&v)).transpose()?;
    let clone = match extra("clone")? {
        None => None,
        Some(v) => match (v.get("sourceId").and_then(Value::as_str), parse_clone_options(v.get("options"))) {
            (Some(source), Some(o)) => Some((source.to_string(), o)),
            _ => return Err(ApiError::Invalid(HashMap::new())),
        },
    };
    let taken: Option<(String,)> = sqlx::query_as(r#"SELECT id FROM "Edition" WHERE year = $1"#).bind(b.year).fetch_optional(&s.db).await?;
    if taken.is_some() {
        return Err(invalid_with("year", "yearTaken"));
    }
    let logo = store_image(&parts, "logo").await.map_err(|e| invalid_with("logo", e))?;
    let avatar = store_image(&parts, "avatar").await.map_err(|e| invalid_with("avatar", e))?;

    let id = new_id();
    let mut tx = s.db.begin().await?;
    let ins = format!(
        r#"INSERT INTO "Edition" (id, year, name, "nameTa", "startDate", "endDate", venue, "logoUrl", "updatedAt", "memorialText", "memorialTextTa", "avatarUrl")
           VALUES ($1, $2, $3, $4, $5::text::date, $6::text::date, $7, $8, {NOW_UTC}, $9, $10, $11)"#
    );
    let res = sqlx::query(sqlx::AssertSqlSafe(ins))
        .bind(&id)
        .bind(b.year)
        .bind(&b.name)
        .bind(&b.name_ta)
        .bind(b.start_date.map(|d| d.to_string()))
        .bind(b.end_date.map(|d| d.to_string()))
        .bind(&b.venue)
        .bind(&logo)
        .bind(&b.memorial_text)
        .bind(&b.memorial_text_ta)
        .bind(&avatar)
        .execute(&mut *tx)
        .await;
    if let Err(sqlx::Error::Database(e)) = &res {
        if e.is_unique_violation() {
            return Err(invalid_with("year", "yearTaken"));
        }
    }
    res?;
    let after = fetch_edition(&mut tx, &id).await?;
    audit::write(
        &mut tx,
        AuditEntry {
            actor: actor(&user),
            action: "edition.create",
            entity_type: "Edition",
            entity_id: &id,
            edition_id: Some(&id),
            before: None,
            after: after.map(|e| json!(e)),
            reason: None,
            ip: None,
        },
    )
    .await?;
    if let Some((source_id, o)) = &clone {
        copy_config(&mut tx, &user, &id, source_id, *o).await?;
        sqlx::query(r#"UPDATE "Edition" SET ("markSheetTemplate", "markSheetOptions") = (SELECT "markSheetTemplate", "markSheetOptions" FROM "Edition" WHERE id = $2) WHERE id = $1"#)
            .bind(&id)
            .bind(source_id)
            .execute(&mut *tx)
            .await?;
    }
    if let Some(p) = &settings {
        apply_settings(&mut tx, &user, &id, p).await?;
    }
    tx.commit().await?;
    Ok(ok_id(&id))
}

pub async fn update_edition(
    user: AuthUser,
    State(s): State<AppState>,
    Path(id): Path<String>,
    headers: HeaderMap,
    body: Bytes,
) -> Result<Json<Value>, ApiError> {
    user.require(Action::SetupManage)?;
    let parts = form(&headers, &body)?;
    let fields = text_fields(&parts);
    let b = parse_basics(&fields)?;
    let clash: Option<(String,)> =
        sqlx::query_as(r#"SELECT id FROM "Edition" WHERE year = $1 AND id <> $2 LIMIT 1"#).bind(b.year).bind(&id).fetch_optional(&s.db).await?;
    if clash.is_some() {
        return Err(invalid_with("year", "yearTaken"));
    }
    let logo = store_image(&parts, "logo").await.map_err(|e| invalid_with("logo", e))?;
    let avatar = store_image(&parts, "avatar").await.map_err(|e| invalid_with("avatar", e))?;
    let remove_logo = fields.get("removeLogo").is_some_and(|v| v == "1");
    let remove_avatar = fields.get("removeAvatar").is_some_and(|v| v == "1");

    let mut tx = s.db.begin().await?;
    let Some(before) = fetch_edition(&mut tx, &id).await? else { return Err(ApiError::NotFound) };
    if b.year != before.year && has_entries(&mut tx, &id).await? {
        return Err(invalid_with("year", "yearLocked"));
    }
    let upd = format!(
        r#"UPDATE "Edition" SET year = $2, name = $3, "nameTa" = $4, "startDate" = $5::text::date, "endDate" = $6::text::date,
             venue = $7,
             "logoUrl" = CASE WHEN $8::text IS NOT NULL THEN $8::text WHEN $9 THEN NULL ELSE "logoUrl" END,
             "updatedAt" = {NOW_UTC}, "memorialText" = $10, "memorialTextTa" = $11,
             "avatarUrl" = CASE WHEN $12::text IS NOT NULL THEN $12::text WHEN $13 THEN NULL ELSE "avatarUrl" END
           WHERE id = $1"#
    );
    let res = sqlx::query(sqlx::AssertSqlSafe(upd))
        .bind(&id)
        .bind(b.year)
        .bind(&b.name)
        .bind(&b.name_ta)
        .bind(b.start_date.map(|d| d.to_string()))
        .bind(b.end_date.map(|d| d.to_string()))
        .bind(&b.venue)
        .bind(&logo)
        .bind(remove_logo)
        .bind(&b.memorial_text)
        .bind(&b.memorial_text_ta)
        .bind(&avatar)
        .bind(remove_avatar)
        .execute(&mut *tx)
        .await;
    if let Err(sqlx::Error::Database(e)) = &res {
        if e.is_unique_violation() {
            return Err(invalid_with("year", "yearTaken"));
        }
    }
    res?;
    let after = fetch_edition(&mut tx, &id).await?;
    audit::write(
        &mut tx,
        AuditEntry {
            actor: actor(&user),
            action: "edition.update",
            entity_type: "Edition",
            entity_id: &id,
            edition_id: Some(&id),
            before: Some(json!(before)),
            after: after.map(|e| json!(e)),
            reason: None,
            ip: None,
        },
    )
    .await?;
    tx.commit().await?;
    Ok(ok())
}

const STATUSES: [&str; 6] = ["DRAFT", "REGISTRATION", "PLANNING", "COMPETING", "RESULTS", "ARCHIVED"];

pub async fn set_edition_status(
    user: AuthUser,
    State(s): State<AppState>,
    Path(id): Path<String>,
    Json(body): Json<Value>,
) -> Result<Json<Value>, ApiError> {
    user.require(Action::SetupManage)?;
    let Some(to) = body.get("to").and_then(Value::as_str).filter(|t| STATUSES.contains(t)) else {
        return Err(ApiError::Invalid(HashMap::new()));
    };
    let mut tx = s.db.begin().await?;
    let before: Option<(String,)> = sqlx::query_as(r#"SELECT status::text FROM "Edition" WHERE id = $1 FOR UPDATE"#).bind(&id).fetch_optional(&mut *tx).await?;
    let Some((from,)) = before else { return Err(ApiError::NotFound) };
    if !can_transition(&from, to) {
        return Err(ApiError::Conflict("badTransition"));
    }
    let upd = format!(r#"UPDATE "Edition" SET status = $2::text::"EditionStatus", "updatedAt" = {NOW_UTC} WHERE id = $1"#);
    sqlx::query(sqlx::AssertSqlSafe(upd)).bind(&id).bind(to).execute(&mut *tx).await?;
    audit::write(
        &mut tx,
        AuditEntry {
            actor: actor(&user),
            action: "edition.status",
            entity_type: "Edition",
            entity_id: &id,
            edition_id: Some(&id),
            before: Some(json!({ "status": from })),
            after: Some(json!({ "status": to })),
            reason: None,
            ip: None,
        },
    )
    .await?;
    tx.commit().await?;
    Ok(ok())
}

// ---------------------------------------------------------------- clone

#[derive(Clone, Copy, Serialize)]
struct CloneOptions {
    categories: bool,
    schemes: bool,
    competitions: bool,
    rooms: bool,
    templates: bool,
}

/// `cloneOptionsSchema` (all five booleans required), then "competitions needs categories and schemes".
fn parse_clone_options(v: Option<&Value>) -> Option<CloneOptions> {
    let o = v?.as_object()?;
    let b = |k: &str| o.get(k).and_then(Value::as_bool);
    let mut r = CloneOptions {
        categories: b("categories")?,
        schemes: b("schemes")?,
        competitions: b("competitions")?,
        rooms: b("rooms")?,
        templates: b("templates")?,
    };
    if r.competitions {
        r.categories = true;
        r.schemes = true;
    }
    Some(r)
}

async fn count(tx: &mut PgConnection, table: &str, edition_id: &str) -> Result<i64, sqlx::Error> {
    // `table` is always a literal from this file.
    let sql = format!(r#"SELECT COUNT(*) FROM "{table}" WHERE "editionId" = $1"#);
    sqlx::query_scalar(sqlx::AssertSqlSafe(sql)).bind(edition_id).fetch_one(tx).await
}

pub async fn clone_into_edition(
    user: AuthUser,
    State(s): State<AppState>,
    Json(body): Json<Value>,
) -> Result<Json<Value>, ApiError> {
    user.require(Action::SetupManage)?;
    let target_id = body.get("targetId").and_then(Value::as_str);
    let source_id = body.get("sourceId").and_then(Value::as_str);
    let (Some(target_id), Some(source_id), Some(o)) = (target_id, source_id, parse_clone_options(body.get("options"))) else {
        return Err(ApiError::Invalid(HashMap::new()));
    };
    if target_id == source_id {
        return Err(ApiError::Invalid(HashMap::new()));
    }

    let mut tx = s.db.begin().await?;
    let copied = copy_config(&mut tx, &user, target_id, source_id, o).await?;
    tx.commit().await?;
    Ok(Json(json!({ "ok": true, "copied": copied })))
}

/// Copies the chosen configuration into an empty edition. The caller commits.
async fn copy_config(tx: &mut PgConnection, user: &AuthUser, target_id: &str, source_id: &str, o: CloneOptions) -> Result<Value, ApiError> {
    let target = fetch_edition(&mut *tx, target_id).await?;
    let source = fetch_edition(&mut *tx, source_id).await?;
    let (Some(_), Some(source)) = (target, source) else { return Err(ApiError::NotFound) };

    let mut non_empty = 0;
    if o.categories {
        non_empty += count(&mut *tx, "AgeCategory", target_id).await?;
    }
    if o.schemes {
        non_empty += count(&mut *tx, "MarkingScheme", target_id).await?;
    }
    if o.rooms {
        non_empty += count(&mut *tx, "Room", target_id).await?;
    }
    if o.templates {
        non_empty += count(&mut *tx, "CertificateTemplate", target_id).await?;
    }
    if non_empty > 0 {
        return Err(ApiError::Conflict("targetNotEmpty"));
    }

    let (mut n_cat, mut n_scheme, mut n_comp, mut n_room, mut n_tpl) = (0, 0, 0, 0, 0);
    let mut cat_map: HashMap<String, String> = HashMap::new();
    let mut scheme_map: HashMap<String, String> = HashMap::new();

    if o.categories {
        let cats: Vec<(String, String, String, Option<String>, Option<String>, i32)> = sqlx::query_as(
            r#"SELECT id, code, name, "nameTa", description, "sortOrder" FROM "AgeCategory" WHERE "editionId" = $1 ORDER BY "sortOrder" ASC"#,
        )
        .bind(source_id)
        .fetch_all(&mut *tx)
        .await?;
        for (old, code, name, name_ta, desc, sort) in cats {
            let nid = new_id();
            sqlx::query(r#"INSERT INTO "AgeCategory" (id, "editionId", code, name, "nameTa", description, "sortOrder") VALUES ($1,$2,$3,$4,$5,$6,$7)"#)
                .bind(&nid).bind(target_id).bind(code).bind(name).bind(name_ta).bind(desc).bind(sort)
                .execute(&mut *tx).await?;
            cat_map.insert(old, nid);
            n_cat += 1;
        }
    }
    if o.schemes {
        let schemes: Vec<(String, String, Option<String>)> =
            sqlx::query_as(r#"SELECT id, name, "nameTa" FROM "MarkingScheme" WHERE "editionId" = $1 ORDER BY id"#).bind(source_id).fetch_all(&mut *tx).await?;
        for (old, name, name_ta) in schemes {
            let nid = new_id();
            sqlx::query(r#"INSERT INTO "MarkingScheme" (id, "editionId", name, "nameTa") VALUES ($1,$2,$3,$4)"#)
                .bind(&nid).bind(target_id).bind(name).bind(name_ta).execute(&mut *tx).await?;
            sqlx::query(
                r#"INSERT INTO "Criterion" (id, "schemeId", name, "nameTa", description, "maxMarks", step, "sortOrder")
                   SELECT gen_random_uuid()::text, $2, name, "nameTa", description, "maxMarks", step, "sortOrder"
                   FROM "Criterion" WHERE "schemeId" = $1 ORDER BY "sortOrder" ASC"#,
            )
            .bind(&old).bind(&nid).execute(&mut *tx).await?;
            scheme_map.insert(old, nid);
            n_scheme += 1;
        }
    }
    // (new event, rooms it may use in the source edition)
    let mut restricted: Vec<(String, Vec<String>)> = Vec::new();
    if o.competitions {
        #[derive(FromRow)]
        struct Comp {
            age_category_id: String,
            code: String,
            name: String,
            name_ta: Option<String>,
            description: Option<String>,
            marking_scheme_id: Option<String>,
            winner_places: i32,
            default_judges: i32,
            sort_order: i32,
            time_minutes: Option<i32>,
            time_per_child: bool,
            room_ids: Vec<String>,
            sit_together: bool,
        }
        let comps: Vec<Comp> = sqlx::query_as(
            r#"SELECT c."ageCategoryId" AS age_category_id, c.code, c.name, c."nameTa" AS name_ta, c.description,
                      c."markingSchemeId" AS marking_scheme_id, c."winnerPlaces" AS winner_places,
                      c."defaultJudges" AS default_judges, c."sortOrder" AS sort_order, c."timeMinutes" AS time_minutes, c."timePerChild" AS time_per_child, c."roomIds" AS room_ids, c."sitTogether" AS sit_together
               FROM "Competition" c JOIN "AgeCategory" a ON a.id = c."ageCategoryId"
               WHERE a."editionId" = $1 ORDER BY c."sortOrder" ASC"#,
        )
        .bind(source_id)
        .fetch_all(&mut *tx)
        .await?;
        for c in comps {
            let Some(cat) = cat_map.get(&c.age_category_id) else { continue };
            let scheme = c.marking_scheme_id.as_ref().and_then(|id| scheme_map.get(id));
            // Format and advancement depend on this year's counts, so they start undecided.
            let new_competition = new_id();
            if !c.room_ids.is_empty() {
                restricted.push((new_competition.clone(), c.room_ids));
            }
            sqlx::query(
                r#"INSERT INTO "Competition" (id, "ageCategoryId", code, name, "nameTa", description, "markingSchemeId", "winnerPlaces", "defaultJudges", "sortOrder", "timeMinutes", "timePerChild", "sitTogether")
                   VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)"#,
            )
            .bind(new_competition).bind(cat).bind(c.code).bind(c.name).bind(c.name_ta).bind(c.description)
            .bind(scheme).bind(c.winner_places).bind(c.default_judges).bind(c.sort_order).bind(c.time_minutes).bind(c.time_per_child).bind(c.sit_together)
            .execute(&mut *tx).await?;
            n_comp += 1;
        }
    }
    if o.rooms {
        let mut room_map: std::collections::HashMap<String, String> = Default::default();
        let rooms: Vec<(String, String, Option<String>, i32, Option<String>)> =
            sqlx::query_as(r#"SELECT id, name, building, capacity, notes FROM "Room" WHERE "editionId" = $1 ORDER BY id"#).bind(source_id).fetch_all(&mut *tx).await?;
        for (old, name, building, capacity, notes) in rooms {
            let nid = new_id();
            room_map.insert(old, nid.clone());
            sqlx::query(r#"INSERT INTO "Room" (id, "editionId", name, building, capacity, notes) VALUES ($1,$2,$3,$4,$5,$6)"#)
                .bind(nid).bind(target_id).bind(name).bind(building).bind(capacity).bind(notes)
                .execute(&mut *tx).await?;
            n_room += 1;
        }
        for (competition, old) in &restricted {
            let new: Vec<&String> = old.iter().filter_map(|x| room_map.get(x)).collect();
            sqlx::query(r#"UPDATE "Competition" SET "roomIds" = $2 WHERE id = $1"#).bind(competition).bind(new).execute(&mut *tx).await?;
        }
    }
    if o.templates {
        let ids: Vec<String> = sqlx::query_scalar(r#"SELECT id FROM "CertificateTemplate" WHERE "editionId" = $1 ORDER BY id"#).bind(source_id).fetch_all(&mut *tx).await?;
        for old in ids {
            sqlx::query(
                r#"INSERT INTO "CertificateTemplate" (id, "editionId", kind, locale, name, "pageSize", orientation, "backgroundUrl", html, css, design, "isDefault")
                   SELECT $2, $3, kind, locale, name, "pageSize", orientation, "backgroundUrl", html, css, design, "isDefault"
                   FROM "CertificateTemplate" WHERE id = $1"#,
            )
            .bind(&old).bind(new_id()).bind(target_id).execute(&mut *tx).await?;
            n_tpl += 1;
        }
    }

    let copied = json!({ "categories": n_cat, "schemes": n_scheme, "competitions": n_comp, "rooms": n_room, "templates": n_tpl });
    audit::write(
        &mut *tx,
        AuditEntry {
            actor: actor(user),
            action: "edition.clone",
            entity_type: "Edition",
            entity_id: target_id,
            edition_id: Some(target_id),
            before: None,
            after: Some(json!({ "sourceId": source_id, "sourceYear": source.year, "options": o, "copied": copied })),
            reason: None,
            ip: None,
        },
    )
    .await?;
    Ok(copied)
}

// ---------------------------------------------------------------- settings

struct Settings {
    index_pattern: String,
    sequence_scope: String,
    ranking_mode: String,
    format_threshold: i64,
    certs_absent: bool,
    public_results: bool,
}

/// `settingsSchema`. First error per key wins, like `fieldErrors()`.
fn parse_settings(v: &Value) -> Result<Settings, ApiError> {
    let mut errs = Fields::new();
    let mut bad = |k: &str, m: &str| {
        errs.entry(k.to_string()).or_insert_with(|| m.to_string());
    };
    let mut index_pattern = String::new();
    match v.get("indexPattern").and_then(Value::as_str) {
        None => bad("indexPattern", "invalid"),
        Some(p) => {
            index_pattern = p.trim().to_string();
            if js_len(&index_pattern) > 80 {
                bad("indexPattern", "invalid");
            } else if !validate_index_pattern(&index_pattern).is_empty() {
                bad("indexPattern", "pattern");
            }
        }
    }
    let one_of = |k: &str, allowed: [&str; 2]| v.get(k).and_then(Value::as_str).filter(|s| allowed.contains(s)).map(String::from);
    let sequence_scope = one_of("sequenceScope", ["EDITION", "CATEGORY"]);
    if sequence_scope.is_none() {
        bad("sequenceScope", "invalid");
    }
    let ranking_mode = one_of("rankingMode", ["STANDARD", "DENSE"]);
    if ranking_mode.is_none() {
        bad("rankingMode", "invalid");
    }
    let threshold = match v.get("formatThreshold") {
        Some(Value::Number(n)) => n.as_f64().filter(|f| f.fract() == 0.0).map(|f| f as i64),
        Some(Value::String(s)) => coerce_int(s),
        _ => None,
    }
    .filter(|n| (1..=10000).contains(n));
    if threshold.is_none() {
        bad("formatThreshold", "invalid");
    }
    let certs = v.get("participationCertsForAbsent").and_then(Value::as_bool);
    if certs.is_none() {
        bad("participationCertsForAbsent", "invalid");
    }
    let public = v.get("publicResultsEnabled").and_then(Value::as_bool);
    if public.is_none() {
        bad("publicResultsEnabled", "invalid");
    }
    if !errs.is_empty() {
        return Err(ApiError::Invalid(errs));
    }
    Ok(Settings {
        index_pattern,
        sequence_scope: sequence_scope.unwrap(),
        ranking_mode: ranking_mode.unwrap(),
        format_threshold: threshold.unwrap(),
        certs_absent: certs.unwrap(),
        public_results: public.unwrap(),
    })
}

fn pick_settings(e: &EditionRow) -> Value {
    json!({
        "indexPattern": e.index_pattern,
        "sequenceScope": e.sequence_scope,
        "rankingMode": e.ranking_mode,
        "formatThreshold": e.format_threshold,
        "participationCertsForAbsent": e.participation_certs_for_absent,
        "publicResultsEnabled": e.public_results_enabled,
    })
}

pub async fn update_settings(
    user: AuthUser,
    State(s): State<AppState>,
    Path(edition_id): Path<String>,
    Json(body): Json<Value>,
) -> Result<Json<Value>, ApiError> {
    user.require(Action::SetupManage)?;
    let p = parse_settings(&body)?;
    let mut tx = s.db.begin().await?;
    apply_settings(&mut tx, &user, &edition_id, &p).await?;
    tx.commit().await?;
    Ok(ok())
}

async fn has_entries(c: &mut PgConnection, edition_id: &str) -> Result<bool, sqlx::Error> {
    sqlx::query_scalar(r#"SELECT EXISTS (SELECT 1 FROM "Entry" WHERE "editionId" = $1)"#).bind(edition_id).fetch_one(c).await
}

async fn locks_of(c: &mut PgConnection, edition_id: &str, status: &str) -> Result<SettingsLocks, sqlx::Error> {
    let entries = has_entries(&mut *c, edition_id).await?;
    let awards: bool = sqlx::query_scalar(
        r#"SELECT EXISTS (SELECT 1 FROM "Award" w JOIN "Participation" p ON p.id = w."participationId" JOIN "Entry" e ON e.id = p."entryId" WHERE e."editionId" = $1)"#,
    )
    .bind(edition_id)
    .fetch_one(c)
    .await?;
    Ok(settings_locks(status, entries, awards))
}

pub async fn get_locks(user: AuthUser, State(s): State<AppState>, Path(edition_id): Path<String>) -> Result<Json<Value>, ApiError> {
    user.require(Action::SetupManage)?;
    let mut c = s.db.acquire().await?;
    let Some(e) = fetch_edition(&mut c, &edition_id).await? else { return Err(ApiError::NotFound) };
    let l = locks_of(&mut c, &edition_id, &e.status).await?;
    Ok(Json(json!({ "numbers": l.numbers, "tie": l.tie })))
}

/// Writes an edition's settings. The caller commits.
async fn apply_settings(tx: &mut PgConnection, user: &AuthUser, edition_id: &str, p: &Settings) -> Result<(), ApiError> {
    let Some(before) = fetch_edition(&mut *tx, edition_id).await? else { return Err(ApiError::NotFound) };
    let locks = locks_of(&mut *tx, edition_id, &before.status).await?;
    if locks.numbers && (p.index_pattern != before.index_pattern || p.sequence_scope != before.sequence_scope) {
        return Err(ApiError::Conflict("numbersLocked"));
    }
    if locks.tie && p.ranking_mode != before.ranking_mode {
        return Err(ApiError::Conflict("tieLocked"));
    }
    let upd = format!(
        r#"UPDATE "Edition" SET "indexPattern" = $2, "sequenceScope" = $3::text::"SequenceScope", "rankingMode" = $4::text::"RankingMode",
             "formatThreshold" = $5, "participationCertsForAbsent" = $6, "publicResultsEnabled" = $7, "updatedAt" = {NOW_UTC}
           WHERE id = $1"#
    );
    sqlx::query(sqlx::AssertSqlSafe(upd))
        .bind(edition_id)
        .bind(&p.index_pattern)
        .bind(&p.sequence_scope)
        .bind(&p.ranking_mode)
        .bind(p.format_threshold as i32)
        .bind(p.certs_absent)
        .bind(p.public_results)
        .execute(&mut *tx)
        .await?;
    let after = fetch_edition(&mut *tx, edition_id).await?;
    audit::write(
        &mut *tx,
        AuditEntry {
            actor: actor(user),
            action: "edition.settings",
            entity_type: "Edition",
            entity_id: edition_id,
            edition_id: Some(edition_id),
            before: Some(pick_settings(&before)),
            after: after.as_ref().map(pick_settings),
            reason: None,
            ip: None,
        },
    )
    .await?;
    Ok(())
}

// ---------------------------------------------------------------- queries

#[derive(serde::Deserialize)]
pub struct IdQuery {
    id: String,
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EditionQuery {
    edition_id: String,
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExcludeQuery {
    exclude_id: Option<String>,
}

pub async fn get_edition(_user: AuthUser, State(s): State<AppState>, Query(q): Query<IdQuery>) -> Result<Json<EditionRow>, ApiError> {
    let sql = format!(r#"SELECT {EDITION_COLS} FROM "Edition" WHERE id = $1"#);
    let row: Option<EditionRow> = sqlx::query_as(sqlx::AssertSqlSafe(sql)).bind(&q.id).fetch_optional(&s.db).await?;
    row.map(Json).ok_or(ApiError::NotFound)
}

pub async fn get_category_tree(user: AuthUser, State(s): State<AppState>, Query(q): Query<EditionQuery>) -> Result<Json<Value>, ApiError> {
    user.require(Action::SetupManage)?;
    let cats: Vec<(String, String, String, Option<String>, Option<String>, i64)> = sqlx::query_as(
        r#"SELECT a.id, a.code, a.name, a."nameTa", a.description,
                  (SELECT COUNT(*) FROM "Entry" e WHERE e."ageCategoryId" = a.id)
           FROM "AgeCategory" a WHERE a."editionId" = $1 ORDER BY a."sortOrder" ASC, a.code ASC"#,
    )
    .bind(&q.edition_id)
    .fetch_all(&s.db)
    .await?;

    #[derive(FromRow)]
    struct Comp {
        id: String,
        age_category_id: String,
        code: String,
        name: String,
        name_ta: Option<String>,
        description: Option<String>,
        format: Option<String>,
        winner_places: i32,
        default_judges: i32,
        time_minutes: Option<i32>,
        time_per_child: bool,
        room_ids: Vec<String>,
        scheme_id: Option<String>,
        scheme_name: Option<String>,
        scheme_name_ta: Option<String>,
        participants: i64,
    }
    let comps: Vec<Comp> = sqlx::query_as(
        r#"SELECT c.id, c."ageCategoryId" AS age_category_id, c.code, c.name, c."nameTa" AS name_ta, c.description,
                  c.format::text AS format, c."winnerPlaces" AS winner_places, c."defaultJudges" AS default_judges,
                  c."timeMinutes" AS time_minutes, c."timePerChild" AS time_per_child, c."roomIds" AS room_ids,
                  m.id AS scheme_id, m.name AS scheme_name, m."nameTa" AS scheme_name_ta,
                  (SELECT COUNT(*) FROM "Participation" p JOIN "Entry" e ON e.id = p."entryId"
                    WHERE p."competitionId" = c.id AND p.withdrawn = false AND e.status = 'REGISTERED') AS participants
           FROM "Competition" c
           JOIN "AgeCategory" a ON a.id = c."ageCategoryId"
           LEFT JOIN "MarkingScheme" m ON m.id = c."markingSchemeId"
           WHERE a."editionId" = $1 ORDER BY c."sortOrder" ASC, c.code ASC"#,
    )
    .bind(&q.edition_id)
    .fetch_all(&s.db)
    .await?;

    let items: Vec<Value> = cats
        .into_iter()
        .map(|(id, code, name, name_ta, description, entry_count)| {
            let competitions: Vec<Value> = comps
                .iter()
                .filter(|c| c.age_category_id == id)
                .map(|c| {
                    json!({
                        "id": c.id, "code": c.code, "name": c.name, "nameTa": c.name_ta, "description": c.description,
                        "format": c.format, "winnerPlaces": c.winner_places, "defaultJudges": c.default_judges,
                        "timeMinutes": c.time_minutes, "timePerChild": c.time_per_child, "roomIds": c.room_ids,
                        "markingScheme": c.scheme_id.as_ref().map(|id| json!({ "id": id, "name": c.scheme_name, "nameTa": c.scheme_name_ta })),
                        "participants": c.participants,
                    })
                })
                .collect();
            json!({ "id": id, "code": code, "name": name, "nameTa": name_ta, "description": description,
                    "entryCount": entry_count, "competitions": competitions })
        })
        .collect();
    Ok(Json(json!({ "items": items })))
}

pub async fn list_scheme_options(user: AuthUser, State(s): State<AppState>, Query(q): Query<EditionQuery>) -> Result<Json<Value>, ApiError> {
    user.require(Action::SetupManage)?;
    let rows: Vec<(String, String, Option<String>)> =
        sqlx::query_as(r#"SELECT id, name, "nameTa" FROM "MarkingScheme" WHERE "editionId" = $1 ORDER BY name ASC"#).bind(&q.edition_id).fetch_all(&s.db).await?;
    let items: Vec<Value> = rows.into_iter().map(|(id, name, name_ta)| json!({ "id": id, "name": name, "nameTa": name_ta })).collect();
    Ok(Json(json!({ "items": items })))
}

pub async fn list_rooms(user: AuthUser, State(s): State<AppState>, Query(q): Query<EditionQuery>) -> Result<Json<Value>, ApiError> {
    user.require(Action::SetupManage)?;
    let rows: Vec<(String, String, Option<String>, i32, Option<String>, i64)> = sqlx::query_as(
        r#"SELECT r.id, r.name, r.building, r.capacity, r.notes, (SELECT COUNT(*) FROM "Round" x WHERE x."roomId" = r.id)
           FROM "Room" r WHERE r."editionId" = $1 ORDER BY r.building ASC, r.name ASC"#,
    )
    .bind(&q.edition_id)
    .fetch_all(&s.db)
    .await?;
    let items: Vec<Value> = rows
        .into_iter()
        .map(|(id, name, building, capacity, notes, rc)| json!({ "id": id, "name": name, "building": building, "capacity": capacity, "notes": notes, "roundCount": rc }))
        .collect();
    Ok(Json(json!({ "items": items })))
}

pub async fn list_clone_sources(user: AuthUser, State(s): State<AppState>, Query(q): Query<ExcludeQuery>) -> Result<Json<Value>, ApiError> {
    user.require(Action::SetupManage)?;
    let rows: Vec<(String, i32, String, Option<String>, i64, i64, i64, i64, i64)> = sqlx::query_as(
        r#"SELECT e.id, e.year, e.name, e."nameTa",
             (SELECT COUNT(*) FROM "AgeCategory" x WHERE x."editionId" = e.id),
             (SELECT COUNT(*) FROM "Competition" c JOIN "AgeCategory" a ON a.id = c."ageCategoryId" WHERE a."editionId" = e.id),
             (SELECT COUNT(*) FROM "MarkingScheme" x WHERE x."editionId" = e.id),
             (SELECT COUNT(*) FROM "Room" x WHERE x."editionId" = e.id),
             (SELECT COUNT(*) FROM "CertificateTemplate" x WHERE x."editionId" = e.id)
           FROM "Edition" e WHERE ($1::text IS NULL OR e.id <> $1) ORDER BY e.year DESC"#,
    )
    .bind(&q.exclude_id)
    .fetch_all(&s.db)
    .await?;
    let items: Vec<Value> = rows
        .into_iter()
        .map(|(id, year, name, name_ta, cats, comps, schemes, rooms, tpls)| {
            json!({ "id": id, "year": year, "name": name, "nameTa": name_ta,
                    "counts": { "categories": cats, "competitions": comps, "schemes": schemes, "rooms": rooms, "templates": tpls } })
        })
        .collect();
    Ok(Json(json!({ "items": items })))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn f(pairs: &[(&str, &str)]) -> Fields {
        pairs.iter().map(|(k, v)| (k.to_string(), v.to_string())).collect()
    }

    fn errs(r: Result<Basics, ApiError>) -> Fields {
        match r {
            Err(ApiError::Invalid(m)) => m,
            _ => panic!("expected Invalid"),
        }
    }

    #[test]
    fn basics_validation() {
        assert!(parse_basics(&f(&[("year", "2026"), ("name", " Fest ")])).is_ok());
        let e = errs(parse_basics(&f(&[("year", "1999"), ("name", "")])));
        assert_eq!(e["year"], "invalid");
        assert_eq!(e["name"], "invalid");
        let e = errs(parse_basics(&f(&[("year", "2026"), ("name", "x"), ("startDate", "2026-05-02"), ("endDate", "2026-05-01")])));
        assert_eq!(e["endDate"], "dateOrder");
        let e = errs(parse_basics(&f(&[("year", "2026"), ("name", "x"), ("startDate", "nope")])));
        assert_eq!(e["startDate"], "invalid");
        assert!(parse_basics(&f(&[("year", "2026"), ("name", "x"), ("startDate", ""), ("venue", "  ")])).is_ok());
    }

    #[test]
    fn settings_validation() {
        let ok = json!({"indexPattern":"{YY}-{CAT}-{SEQ:4}","sequenceScope":"EDITION","rankingMode":"DENSE","formatThreshold":"30",
            "participationCertsForAbsent":true,"publicResultsEnabled":false});
        assert!(parse_settings(&ok).is_ok());
        let mut bad = ok.clone();
        bad["indexPattern"] = json!("no-seq");
        bad["formatThreshold"] = json!(0);
        let Err(ApiError::Invalid(m)) = parse_settings(&bad) else { panic!() };
        assert_eq!(m["indexPattern"], "pattern");
        assert_eq!(m["formatThreshold"], "invalid");
    }

    #[test]
    fn clone_options_force_dependencies() {
        let o = parse_clone_options(Some(&json!({"categories":false,"schemes":false,"competitions":true,"rooms":false,"templates":false}))).unwrap();
        assert!(o.categories && o.schemes);
        assert!(parse_clone_options(Some(&json!({"categories":true}))).is_none());
    }

    #[test]
    fn multipart_roundtrip() {
        let body = b"--XX\r\nContent-Disposition: form-data; name=\"year\"\r\n\r\n2026\r\n--XX\r\nContent-Disposition: form-data; name=\"logo\"; filename=\"a.png\"\r\nContent-Type: image/png\r\n\r\n\x89PNG\r\n\r\n--XX--\r\n";
        let parts = parse_multipart("multipart/form-data; boundary=XX", body).unwrap();
        assert_eq!(parts.len(), 2);
        assert_eq!(parts[0].name, "year");
        assert_eq!(parts[0].data, b"2026");
        assert_eq!(parts[1].filename.as_deref(), Some("a.png"));
        assert_eq!(parts[1].content_type.as_deref(), Some("image/png"));
        assert_eq!(parts[1].data, b"\x89PNG\r\n");
        assert!(parse_multipart("application/json", body).is_none());
    }

    #[test]
    fn image_sniffing() {
        let png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0];
        assert!(image_matches(&png, "image/png"));
        assert!(!image_matches(&png, "image/jpeg"));
        assert!(image_matches(b"<svg xmlns='x'></svg>", "image/svg+xml"));
        assert!(!image_matches(b"<svg><script>1</script></svg>", "image/svg+xml"));
        assert!(!image_matches(b"<svg onload=\"x()\"></svg>", "image/svg+xml"));
    }
}
