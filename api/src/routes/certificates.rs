//! Certificates and their templates: src/server/actions/certificates.ts + queries/certificates.ts,
//! services/certificateRender.ts and the PDF / ZIP downloads.
use axum::http::HeaderValue;
use std::{
    collections::HashMap,
    io::{Cursor, Write},
};

use axum::{
    Json, Router,
    body::Bytes,
    extract::{DefaultBodyLimit, Multipart, Path, Query, State},
    http::{StatusCode, header},
    response::{IntoResponse, Response},
    routing::{get, post},
};
use axum_extra::extract::cookie::CookieJar;
use base64::{Engine, engine::general_purpose::STANDARD};
use chrono::{NaiveDateTime, TimeZone, Utc};
use qrcode::{EcLevel, QrCode, render::svg};
use rand::RngExt;
use serde::Deserialize;
use serde_json::{Value, json};
use sqlx::{PgConnection, Row};

use super::{
    AppState,
    edition_settings::image_matches,
    guard::csrf_guarded,
    planning::{actor, iso, key_err, not_found},
    seating::current_edition,
};
use crate::{
    audit::{self, AuditEntry},
    auth::{permissions::Action, session::AuthUser},
    domain::certificate_design::{self, Design},
    domain::certificates::{Locale, RenderOptions, file_stem, long_date, ordinal, parse_run_label, render_template},
    error::ApiError,
    http::{new_id, ok, ok_id},
    pdf,
};

const BATCH_SIZE: usize = 50;
const MAX_ZIP_BATCHES: usize = 60;
const BACKGROUND_MAX: usize = 8 * 1024 * 1024;

pub fn routes() -> Router<AppState> {
    csrf_guarded(
        Router::new()
            .route("/api/certificates/preview-generation", post(preview))
            .route("/api/certificates/plan-generation", post(plan))
            .route("/api/certificates/generate-chunk", post(generate_chunk))
            .route("/api/certificates/batches/{id}/mark-batch-printed", post(mark_printed))
            .route("/api/certificates/save-template", post(save_template))
            .route("/api/certificates/add-starter-templates", post(add_starters))
            .route("/api/certificates/save-template-design", post(save_design))
            .route("/api/certificates/get-design-source", get(design_source))
            .route(
                "/api/certificates/upload-template-background",
                post(upload_background).layer(DefaultBodyLimit::max(BACKGROUND_MAX + 64 * 1024)),
            )
            .route("/api/certificates/templates/{id}/duplicate-template", post(duplicate_template))
            .route("/api/certificates/templates/{id}/set-default-template", post(set_default_template))
            .route("/api/certificates/templates/{id}/delete-template", post(delete_template))
            .route("/api/certificates/find-candidates", get(find))
            .route("/api/certificates/get-scope-options", get(scope_options))
            .route("/api/certificates/list-batches", get(list_batches))
            .route("/api/certificates/list-templates", get(list_templates))
            .route("/api/certificates/get-template", get(get_template))
            .route("/api/certificates/get-verification", get(verification))
            .route("/api/certificates/zip", get(zip_batches))
            .route("/api/print/certificates/{id}/pdf", get(batch_pdf)),
    )
}

fn invalid() -> Response {
    key_err(StatusCode::UNPROCESSABLE_ENTITY, "invalid")
}

fn conflict(key: &str) -> Response {
    key_err(StatusCode::CONFLICT, key)
}

fn no_edition() -> Response {
    key_err(StatusCode::NOT_FOUND, "noEdition")
}

async fn log(
    c: &mut PgConnection,
    user: &AuthUser,
    edition: Option<&str>,
    action: &str,
    entity: (&str, &str),
    before: Option<Value>,
    after: Option<Value>,
) -> Result<(), sqlx::Error> {
    audit::write(c, AuditEntry { actor: actor(user), action, entity_type: entity.0, entity_id: entity.1, edition_id: edition, before, after, reason: None, ip: None }).await
}

// ───────────────────────── candidates ─────────────────────────

#[derive(Deserialize, Clone)]
#[serde(tag = "type", rename_all = "lowercase")]
enum Scope {
    All,
    Category { id: String },
    Competition { id: String },
}

impl Scope {
    fn parts(&self) -> (&'static str, &str) {
        match self {
            Scope::All => ("all", ""),
            Scope::Category { id } => ("category", id),
            Scope::Competition { id } => ("competition", id),
        }
    }
}

struct Filter<'a> {
    edition: &'a str,
    kind: &'a str,
    scope: (&'a str, &'a str),
    only_unprinted: bool,
    include_absent: bool,
    ids: Option<&'a [String]>,
}

struct Candidate {
    participation_id: String,
    entry_id: String,
    place: Option<i32>,
    entry_locale: String,
}

/// Winner certificates: approved awards only. Participation: present participants unless `include_absent`.
async fn candidates(c: &mut PgConnection, f: Filter<'_>) -> Result<Vec<Candidate>, sqlx::Error> {
    let rows = sqlx::query(
        r#"SELECT p.id, p."entryId", w.place, n."certificateLocale" FROM "Participation" p
           JOIN "Entry" n ON n.id = p."entryId" JOIN "Competition" k ON k.id = p."competitionId" JOIN "AgeCategory" a ON a.id = k."ageCategoryId"
           LEFT JOIN "Award" w ON w."participationId" = p.id
           WHERE NOT p.withdrawn AND n."editionId" = $1 AND n.status::text = 'REGISTERED'
             AND ($2 = 'all' OR ($2 = 'category' AND k."ageCategoryId" = $3) OR ($2 = 'competition' AND k.id = $3))
             AND ($4::text[] IS NULL OR p.id = ANY($4))
             AND CASE WHEN $5 = 'WINNER' THEN w.id IS NOT NULL
                      ELSE $6 OR EXISTS (SELECT 1 FROM "RoundSeat" s WHERE s."participationId" = p.id AND s.attendance::text = 'PRESENT') END
             AND (NOT $7 OR NOT EXISTS (SELECT 1 FROM "Certificate" t WHERE t."participationId" = p.id AND t.kind::text = $5 AND t."printCount" > 0))
           ORDER BY a."sortOrder", k."sortOrder", n."indexNumber""#,
    )
    .bind(f.edition)
    .bind(f.scope.0)
    .bind(f.scope.1)
    .bind(f.ids)
    .bind(f.kind)
    .bind(f.include_absent)
    .bind(f.only_unprinted)
    .fetch_all(c)
    .await?;
    Ok(rows.into_iter().map(|r| Candidate { participation_id: r.get("id"), entry_id: r.get("entryId"), place: r.get("place"), entry_locale: r.get("certificateLocale") }).collect())
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Generation {
    kind: String,
    language: String,
    scope: Scope,
    only_unprinted: bool,
    // generate-chunk only
    #[serde(default)]
    participation_ids: Vec<String>,
    #[serde(default)]
    label: String,
    #[serde(default)]
    part: i64,
    #[serde(default)]
    parts: i64,
}

fn generation(body: &Bytes) -> Option<Generation> {
    let g: Generation = serde_json::from_slice(body).ok()?;
    let scope_ok = matches!(g.scope, Scope::All) || !g.scope.parts().1.is_empty();
    (is_kind(&g.kind) && matches!(g.language.as_str(), "entry" | "en" | "ta") && scope_ok).then_some(g)
}

fn is_kind(k: &str) -> bool {
    k == "WINNER" || k == "PARTICIPATION"
}

fn locale_for(language: &str, c: &Candidate) -> &'static str {
    let wanted = if language == "entry" { c.entry_locale.as_str() } else { language };
    if wanted == "ta" { "ta" } else { "en" }
}

/// (current edition id, whether absent participants also get participation certificates)
async fn edition_of(c: &mut PgConnection, jar: &CookieJar) -> Result<Option<(String, bool)>, sqlx::Error> {
    let Some(id) = current_edition(c, jar).await? else { return Ok(None) };
    let absent = sqlx::query_scalar(r#"SELECT "participationCertsForAbsent" FROM "Edition" WHERE id = $1"#).bind(&id).fetch_one(c).await?;
    Ok(Some((id, absent)))
}

async fn matching(c: &mut PgConnection, g: &Generation, edition: &str, include_absent: bool) -> Result<Vec<Candidate>, sqlx::Error> {
    let f = Filter { edition, kind: &g.kind, scope: g.scope.parts(), only_unprinted: g.only_unprinted, include_absent, ids: None };
    candidates(c, f).await
}

// ───────────────────────── rendering ─────────────────────────

struct Template {
    id: String,
    html: String,
    css: String,
    background: Option<String>,
    page_size: String,
    orientation: String,
}

/// The default template of that kind and language, else the first by name.
async fn pick_template(c: &mut PgConnection, edition: &str, kind: &str, locale: &str) -> Result<Option<Template>, sqlx::Error> {
    let row = sqlx::query(
        r#"SELECT id, html, css, "backgroundUrl", "pageSize", orientation FROM "CertificateTemplate"
           WHERE "editionId" = $1 AND kind::text = $2 AND locale = $3 ORDER BY "isDefault" DESC, name LIMIT 1"#,
    )
    .bind(edition)
    .bind(kind)
    .bind(locale)
    .fetch_optional(c)
    .await?;
    Ok(row.map(|r| Template {
        id: r.get("id"),
        html: r.get("html"),
        css: r.get::<Option<String>, _>("css").unwrap_or_default(),
        background: r.get("backgroundUrl"),
        page_size: r.get("pageSize"),
        orientation: r.get("orientation"),
    }))
}

/// Columns every certificate needs, for a participation joined as q, entry n, person p, category a, edition e, competition k.
const FACTS: &str = r#"n."indexNumber", n.school, n.grade::text AS grade, p."firstName", p."lastName", p."firstNameTa", p."lastNameTa",
    k.name AS competition, k."nameTa" AS competition_ta, a.name AS category, a."nameTa" AS category_ta,
    e.name AS edition, e."nameTa" AS edition_ta, e.year, e."logoUrl""#;

struct Printed {
    locale: String,
    place: Option<i32>,
    created: NaiveDateTime,
    serial: String,
    code: String,
    background: Option<String>,
}

fn app_url() -> String {
    let base = std::env::var("APP_URL").ok().filter(|v| !v.is_empty()).unwrap_or_else(|| "http://localhost:3000".into());
    base.strip_suffix('/').unwrap_or(&base).to_string()
}

fn qr_data_url(text: &str) -> String {
    match QrCode::with_error_correction_level(text, EcLevel::M) {
        Ok(code) => {
            let image = code.render::<svg::Color>().min_dimensions(240, 240).build();
            format!("data:image/svg+xml;base64,{}", STANDARD.encode(image))
        }
        Err(_) => String::new(),
    }
}

fn event_date(t: NaiveDateTime, locale: Locale) -> String {
    let tz: chrono_tz::Tz = std::env::var("TZ_EVENT").ok().and_then(|t| t.parse().ok()).unwrap_or(chrono_tz::Asia::Colombo);
    long_date(tz.from_utc_datetime(&t).date_naive(), locale)
}

/// The template context for one certificate. `inline` turns uploaded images into data URLs (needed for PDF).
fn context(r: &sqlx::postgres::PgRow, p: &Printed, inline: bool) -> Value {
    let loc = if p.locale == "ta" { Locale::Ta } else { Locale::En };
    let pick = |en: &str, ta: &str| {
        let ta: Option<String> = r.get(ta);
        ta.filter(|t| loc == Locale::Ta && !t.is_empty()).unwrap_or_else(|| r.get::<Option<String>, _>(en).unwrap_or_default())
    };
    let en_name = format!("{} {}", r.get::<String, _>("firstName"), r.get::<String, _>("lastName")).trim().to_string();
    let ta_name = [r.get::<Option<String>, _>("firstNameTa"), r.get::<Option<String>, _>("lastNameTa")].into_iter().flatten().filter(|s| !s.is_empty()).collect::<Vec<_>>().join(" ");
    let image = |u: Option<String>| {
        let u = u.unwrap_or_default();
        if inline { pdf::inline_upload(&u) } else { u }
    };
    let verify = format!("{}/verify/{}", app_url(), p.code);
    json!({
        "participant": {
            "fullName": en_name,
            "fullNameTa": if ta_name.is_empty() { &en_name } else { &ta_name },
            "indexNumber": r.get::<String, _>("indexNumber"),
            "school": r.get::<String, _>("school"),
            "grade": r.get::<Option<String>, _>("grade"),
        },
        "competition": { "name": pick("competition", "competition_ta") },
        "category": { "name": pick("category", "category_ta") },
        "place": p.place,
        "placeOrdinal": p.place.map(|n| ordinal(n.into(), loc)).unwrap_or_default(),
        "edition": { "name": pick("edition", "edition_ta"), "year": r.get::<i32, _>("year") },
        "date": event_date(p.created, loc),
        "serial": p.serial,
        "verifyUrl": verify,
        "qrDataUrl": qr_data_url(&verify),
        "logoUrl": image(r.get("logoUrl")),
        "backgroundUrl": image(p.background.clone()),
        "signatures": "",
    })
}

fn body_of(html: &str, ctx: &Value) -> String {
    render_template(html, ctx, &RenderOptions { raw_keys: vec!["signatures".into()] })
}

/// One PDF of a batch, in serial order. `None` when the batch has no certificates.
async fn batch_document(c: &mut PgConnection, batch_id: &str) -> Result<Option<String>, sqlx::Error> {
    let sql = format!(
        r#"SELECT {FACTS}, t.locale, t.place, t."createdAt", t.serial, t."verifyCode", m.id AS template_id, m.html, m.css,
                  m."backgroundUrl", m."pageSize", m.orientation
           FROM "Certificate" t JOIN "CertificateTemplate" m ON m.id = t."templateId"
           JOIN "Entry" n ON n.id = t."entryId" JOIN "Person" p ON p.id = n."personId" JOIN "AgeCategory" a ON a.id = n."ageCategoryId"
           JOIN "Edition" e ON e.id = n."editionId"
           LEFT JOIN "Participation" q ON q.id = t."participationId" LEFT JOIN "Competition" k ON k.id = q."competitionId"
           WHERE t."batchId" = $1 ORDER BY t.serial"#
    );
    let rows = sqlx::query(sqlx::AssertSqlSafe(sql)).bind(batch_id).fetch_all(c).await?;
    let Some(first) = rows.first() else { return Ok(None) };
    let (size, orientation): (String, String) = (first.get("pageSize"), first.get("orientation"));
    let mut css: Vec<(String, String)> = Vec::new();
    let pages: Vec<pdf::Page> = rows
        .iter()
        .map(|r| {
            let template: String = r.get("template_id");
            if !css.iter().any(|(id, _)| *id == template) {
                css.push((template, r.get::<Option<String>, _>("css").unwrap_or_default()));
            }
            let printed = Printed {
                locale: r.get("locale"),
                place: r.get("place"),
                created: r.get("createdAt"),
                serial: r.get("serial"),
                code: r.get("verifyCode"),
                background: r.get("backgroundUrl"),
            };
            pdf::Page { lang: printed.locale.clone(), body: body_of(r.get("html"), &context(r, &printed, true)) }
        })
        .collect();
    let css = css.into_iter().map(|c| c.1).collect::<Vec<_>>().join("\n");
    Ok(Some(pdf::document(&pages, &css, &size, &orientation)))
}

// ───────────────────────── generation ─────────────────────────

/// Eligible count plus a live preview of the first certificate (serial and code are placeholders).
async fn preview(user: AuthUser, State(s): State<AppState>, jar: CookieJar, body: Bytes) -> Result<Response, ApiError> {
    user.require(Action::CertificatesManage)?;
    let Some(g) = generation(&body) else { return Ok(invalid()) };
    let mut c = s.db.acquire().await?;
    let Some((edition, absent)) = edition_of(&mut c, &jar).await? else { return Ok(no_edition()) };
    let list = matching(&mut c, &g, &edition, absent).await?;
    let empty = |total: usize, missing: bool| Json(json!({ "ok": true, "total": total, "document": null, "name": null, "missingTemplate": missing })).into_response();
    let Some(first) = list.first() else { return Ok(empty(0, false)) };
    let locale = locale_for(&g.language, first);
    let Some(t) = pick_template(&mut c, &edition, &g.kind, locale).await? else { return Ok(empty(list.len(), true)) };
    let sql = format!(
        r#"SELECT {FACTS} FROM "Participation" q JOIN "Entry" n ON n.id = q."entryId" JOIN "Person" p ON p.id = n."personId"
           JOIN "AgeCategory" a ON a.id = n."ageCategoryId" JOIN "Edition" e ON e.id = n."editionId" JOIN "Competition" k ON k.id = q."competitionId"
           WHERE q.id = $1"#
    );
    let r = sqlx::query(sqlx::AssertSqlSafe(sql)).bind(&first.participation_id).fetch_one(&mut *c).await?;
    let letter = if g.kind == "WINNER" { "W" } else { "P" };
    let printed = Printed {
        locale: locale.into(),
        place: first.place.filter(|_| g.kind == "WINNER"),
        created: Utc::now().naive_utc(),
        serial: format!("{}-{letter}-00000", r.get::<i32, _>("year")),
        code: "PREVIEW0000".into(),
        background: t.background.clone(),
    };
    // Same self-contained iframe document as components/certificates/document.ts.
    let document = format!(
        r#"<!doctype html><html lang="{locale}"><head><meta charset="utf-8"><style>html,body{{margin:0;padding:0;background:#fff}}.cm-page{{overflow:hidden}}.cm-page+.cm-page{{break-before:page}}{css}</style></head><body><section class="cm-page">{body}</section></body></html>"#,
        css = t.css,
        body = body_of(&t.html, &context(&r, &printed, false)),
    );
    let name = format!("{} {}", r.get::<String, _>("firstName"), r.get::<String, _>("lastName"));
    let spec = json!({ "pageSize": t.page_size, "orientation": t.orientation });
    Ok(Json(json!({ "ok": true, "total": list.len(), "document": document, "spec": spec, "name": name, "missingTemplate": false })).into_response())
}

/// Step 1 of a run: the ids to generate, which the client sends back in chunks.
async fn plan(user: AuthUser, State(s): State<AppState>, jar: CookieJar, body: Bytes) -> Result<Response, ApiError> {
    user.require(Action::CertificatesManage)?;
    let Some(g) = generation(&body) else { return Ok(invalid()) };
    let mut c = s.db.acquire().await?;
    let Some((edition, absent)) = edition_of(&mut c, &jar).await? else { return Ok(no_edition()) };
    let ids: Vec<String> = matching(&mut c, &g, &edition, absent).await?.into_iter().map(|c| c.participation_id).collect();
    Ok(Json(json!({ "ok": true, "ids": ids, "batchSize": BATCH_SIZE })).into_response())
}

fn new_verify_code() -> String {
    const ALPHABET: &[u8] = b"ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no look-alikes (0/O, 1/I)
    let mut rng = rand::rng();
    (0..10).map(|_| ALPHABET[usize::from(rng.random::<u8>()) % ALPHABET.len()] as char).collect()
}

/// Step 2: one batch of at most 50 certificates. Eligibility is re-checked here.
async fn generate_chunk(user: AuthUser, State(s): State<AppState>, jar: CookieJar, body: Bytes) -> Result<Response, ApiError> {
    user.require(Action::CertificatesManage)?;
    let Some(g) = generation(&body) else { return Ok(invalid()) };
    let label = g.label.trim();
    let ids_ok = (1..=BATCH_SIZE).contains(&g.participation_ids.len()) && g.participation_ids.iter().all(|i| !i.is_empty());
    if !ids_ok || label.encode_utf16().count() > 80 || g.part < 1 || g.parts < 1 {
        return Ok(invalid());
    }
    let mut tx = s.db.begin().await?;
    let Some((edition, absent)) = edition_of(&mut tx, &jar).await? else { return Ok(no_edition()) };
    let letter = if g.kind == "WINNER" { "W" } else { "P" };
    // Serialise serial allocation per edition and kind.
    sqlx::query("SELECT pg_advisory_xact_lock(hashtext($1))").bind(format!("{edition}{letter}")).execute(&mut *tx).await?;

    let f = Filter { edition: &edition, kind: &g.kind, scope: ("all", ""), only_unprinted: false, include_absent: absent, ids: Some(&g.participation_ids) };
    let list = candidates(&mut tx, f).await?;
    if list.is_empty() {
        return Ok(conflict("nothingEligible"));
    }
    let mut templates: HashMap<&str, String> = HashMap::new();
    for locale in ["en", "ta"] {
        if let Some(t) = pick_template(&mut tx, &edition, &g.kind, locale).await? {
            templates.insert(locale, t.id);
        }
    }
    if list.iter().any(|c| !templates.contains_key(locale_for(&g.language, c))) {
        return Ok(conflict("missingTemplate"));
    }

    let year: i32 = sqlx::query_scalar(r#"SELECT year FROM "Edition" WHERE id = $1"#).bind(&edition).fetch_one(&mut *tx).await?;
    let prefix = format!("{year}-{letter}-");
    let label = if g.parts > 1 { format!("{label} ({}/{})", g.part, g.parts) } else { label.to_string() };
    let last: Option<String> = sqlx::query_scalar(r#"SELECT serial FROM "Certificate" WHERE starts_with(serial, $1) ORDER BY serial DESC LIMIT 1"#)
        .bind(&prefix)
        .fetch_optional(&mut *tx)
        .await?;
    let mut seq: u32 = last.and_then(|s| s[prefix.len()..].parse().ok()).unwrap_or(0);

    let batch = new_id();
    let now = Utc::now().naive_utc();
    sqlx::query(r#"INSERT INTO "CertificateBatch" (id, "editionId", kind, label, count, "createdById", "createdAt") VALUES ($1, $2, $3::"CertificateKind", $4, $5, $6, $7)"#)
        .bind(&batch)
        .bind(&edition)
        .bind(&g.kind)
        .bind((!label.is_empty()).then_some(&label))
        .bind(list.len() as i32)
        .bind(&user.id)
        .bind(now)
        .execute(&mut *tx)
        .await?;
    for c in &list {
        let locale = locale_for(&g.language, c);
        let place = c.place.filter(|_| g.kind == "WINNER");
        // Reuse a not-yet-printed certificate (any language) rather than minting a second serial.
        let existing: Option<String> = sqlx::query_scalar(
            r#"SELECT id FROM "Certificate" WHERE "participationId" = $1 AND kind::text = $2 AND "printCount" = 0 ORDER BY "createdAt" LIMIT 1"#,
        )
        .bind(&c.participation_id)
        .bind(&g.kind)
        .fetch_optional(&mut *tx)
        .await?;
        if let Some(id) = existing {
            sqlx::query(r#"UPDATE "Certificate" SET "batchId" = $2, "templateId" = $3, locale = $4, place = $5 WHERE id = $1"#)
                .bind(id)
                .bind(&batch)
                .bind(&templates[locale])
                .bind(locale)
                .bind(place)
                .execute(&mut *tx)
                .await?;
        } else {
            seq += 1;
            sqlx::query(
                r#"INSERT INTO "Certificate" (id, serial, "verifyCode", "entryId", "participationId", "templateId", "batchId", kind, locale, place, "createdAt")
                   VALUES ($1, $2, $3, $4, $5, $6, $7, $8::"CertificateKind", $9, $10, $11)"#,
            )
            .bind(new_id())
            .bind(format!("{prefix}{seq:05}"))
            .bind(new_verify_code())
            .bind(&c.entry_id)
            .bind(&c.participation_id)
            .bind(&templates[locale])
            .bind(&batch)
            .bind(&g.kind)
            .bind(locale)
            .bind(place)
            .bind(now)
            .execute(&mut *tx)
            .await?;
        }
    }
    // Batches emptied because their certificates moved into this one.
    sqlx::query(
        r#"DELETE FROM "CertificateBatch" b WHERE b."editionId" = $1 AND b.kind::text = $2 AND b.id <> $3
           AND NOT EXISTS (SELECT 1 FROM "Certificate" t WHERE t."batchId" = b.id)"#,
    )
    .bind(&edition)
    .bind(&g.kind)
    .bind(&batch)
    .execute(&mut *tx)
    .await?;
    let after = json!({ "kind": g.kind, "count": list.len(), "label": label });
    log(&mut tx, &user, Some(&edition), "certificate.batch.create", ("CertificateBatch", &batch), None, Some(after)).await?;
    tx.commit().await?;
    Ok(Json(json!({ "ok": true, "batchId": batch, "count": list.len() })).into_response())
}

/// Print and reprint both land here; every call raises printCount and is audited.
async fn mark_printed(user: AuthUser, State(s): State<AppState>, Path(id): Path<String>) -> Result<Response, ApiError> {
    user.require(Action::CertificatesManage)?;
    let mut tx = s.db.begin().await?;
    let Some(edition) = sqlx::query_scalar::<_, String>(r#"SELECT "editionId" FROM "CertificateBatch" WHERE id = $1 FOR UPDATE"#)
        .bind(&id)
        .fetch_optional(&mut *tx)
        .await?
    else {
        return Ok(not_found());
    };
    let before: i32 = sqlx::query_scalar(r#"SELECT COALESCE(MAX("printCount"), 0) FROM "Certificate" WHERE "batchId" = $1"#).bind(&id).fetch_one(&mut *tx).await?;
    sqlx::query(r#"UPDATE "Certificate" SET "printCount" = "printCount" + 1, "lastPrintedAt" = $2 WHERE "batchId" = $1"#)
        .bind(&id)
        .bind(Utc::now().naive_utc())
        .execute(&mut *tx)
        .await?;
    let after = json!({ "printRuns": before + 1, "reprint": before > 0 });
    log(&mut tx, &user, Some(&edition), "certificate.batch.print", ("CertificateBatch", &id), Some(json!({ "printRuns": before })), Some(after)).await?;
    tx.commit().await?;
    Ok(Json(json!({ "ok": true, "runs": before + 1 })).into_response())
}

// ───────────────────────── templates ─────────────────────────

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SaveTemplate {
    id: String,
    name: String,
    html: String,
    css: String,
    background_url: Value,
}

async fn save_template(user: AuthUser, State(s): State<AppState>, jar: CookieJar, body: Bytes) -> Result<Response, ApiError> {
    user.require(Action::CertificatesManage)?;
    let Ok(d) = serde_json::from_slice::<SaveTemplate>(&body) else { return Ok(invalid()) };
    let name = d.name.trim();
    let background = d.background_url.as_str();
    let len = |v: &str| v.encode_utf16().count();
    let background_ok = d.background_url.is_null() || background.is_some_and(|b| len(b) <= 2000);
    if d.id.is_empty() || !(1..=120).contains(&len(name)) || !(1..=100_000).contains(&len(&d.html)) || len(&d.css) > 100_000 || !background_ok {
        return Ok(invalid());
    }
    let mut tx = s.db.begin().await?;
    let Some(edition) = current_edition(&mut tx, &jar).await? else { return Ok(no_edition()) };
    let Some((old_name, old_len)) = sqlx::query_as::<_, (String, i32)>(r#"SELECT name, length(html) FROM "CertificateTemplate" WHERE id = $1 AND "editionId" = $2 FOR UPDATE"#)
        .bind(&d.id)
        .bind(&edition)
        .fetch_optional(&mut *tx)
        .await?
    else {
        return Ok(not_found());
    };
    sqlx::query(r#"UPDATE "CertificateTemplate" SET name = $2, html = $3, css = $4, "backgroundUrl" = $5, design = CASE WHEN html = $3 AND css IS NOT DISTINCT FROM $4 THEN design END WHERE id = $1"#)
        .bind(&d.id)
        .bind(name)
        .bind(&d.html)
        .bind(&d.css)
        .bind(background)
        .execute(&mut *tx)
        .await?;
    let before = json!({ "name": old_name, "htmlLength": old_len });
    let after = json!({ "name": name, "htmlLength": len(&d.html) });
    log(&mut tx, &user, Some(&edition), "certificateTemplate.update", ("CertificateTemplate", &d.id), Some(before), Some(after)).await?;
    tx.commit().await?;
    Ok(ok().into_response())
}

/// Adds the ready-made certificate for every kind and language the edition does not have yet.
async fn add_starters(user: AuthUser, State(s): State<AppState>, jar: CookieJar) -> Result<Response, ApiError> {
    user.require(Action::CertificatesManage)?;
    let mut tx = s.db.begin().await?;
    let Some(edition) = current_edition(&mut tx, &jar).await? else { return Ok(no_edition()) };
    sqlx::query(r#"SELECT id FROM "Edition" WHERE id = $1 FOR UPDATE"#).bind(&edition).execute(&mut *tx).await?;
    for (kind, locale) in [("WINNER", "en"), ("WINNER", "ta"), ("PARTICIPATION", "en"), ("PARTICIPATION", "ta")] {
        let has: bool = sqlx::query_scalar(r#"SELECT EXISTS(SELECT 1 FROM "CertificateTemplate" WHERE "editionId" = $1 AND kind::text = $2 AND locale = $3)"#)
            .bind(&edition)
            .bind(kind)
            .bind(locale)
            .fetch_one(&mut *tx)
            .await?;
        if has {
            continue;
        }
        let design = Design::default();
        let (html, css) = design.build(kind, locale);
        let id = new_id();
        sqlx::query(r#"INSERT INTO "CertificateTemplate" (id, "editionId", kind, locale, name, html, css, design, "isDefault") VALUES ($1, $2, $3::"CertificateKind", $4, $5, $6, $7, $8, true)"#)
            .bind(&id)
            .bind(&edition)
            .bind(kind)
            .bind(locale)
            .bind(certificate_design::usual_words(kind, locale).title)
            .bind(html)
            .bind(css)
            .bind(json!(design))
            .execute(&mut *tx)
            .await?;
        log(&mut tx, &user, Some(&edition), "certificateTemplate.create", ("CertificateTemplate", &id), None, Some(json!({ "readyMade": true }))).await?;
    }
    tx.commit().await?;
    Ok(ok().into_response())
}

async fn save_design(user: AuthUser, State(s): State<AppState>, jar: CookieJar, body: Bytes) -> Result<Response, ApiError> {
    user.require(Action::CertificatesManage)?;
    let Ok(v) = serde_json::from_slice::<Value>(&body) else { return Ok(invalid()) };
    let id = v.get("id").and_then(Value::as_str).unwrap_or_default();
    let name = v.get("name").and_then(Value::as_str).unwrap_or_default().trim();
    let background = v.get("backgroundUrl").and_then(Value::as_str);
    let Some(design) = v.get("design").and_then(|d| serde_json::from_value::<Design>(d.clone()).ok()) else { return Ok(invalid()) };
    if id.is_empty() || !(1..=120).contains(&name.chars().count()) || background.is_some_and(|b| b.len() > 2000 || !b.starts_with("/uploads/") || b.contains(['\'', '"', ')'])) {
        return Ok(invalid());
    }
    if let Err(key) = design.check() {
        return Ok(key_err(StatusCode::BAD_REQUEST, key));
    }
    let mut tx = s.db.begin().await?;
    let Some(edition) = current_edition(&mut tx, &jar).await? else { return Ok(no_edition()) };
    let Some((kind, locale)) = sqlx::query_as::<_, (String, String)>(r#"SELECT kind::text, locale FROM "CertificateTemplate" WHERE id = $1 AND "editionId" = $2 FOR UPDATE"#)
        .bind(id)
        .bind(&edition)
        .fetch_optional(&mut *tx)
        .await?
    else {
        return Ok(not_found());
    };
    let (html, css) = design.build(&kind, &locale);
    sqlx::query(r#"UPDATE "CertificateTemplate" SET name = $2, html = $3, css = $4, "backgroundUrl" = $5, design = $6 WHERE id = $1"#)
        .bind(id)
        .bind(name)
        .bind(&html)
        .bind(css)
        .bind(background)
        .bind(json!(design))
        .execute(&mut *tx)
        .await?;
    log(&mut tx, &user, Some(&edition), "certificateTemplate.update", ("CertificateTemplate", id), None, Some(json!({ "name": name, "htmlLength": html.len() }))).await?;
    tx.commit().await?;
    Ok(ok().into_response())
}

/// The file to download and change, and the usual wording to show in empty boxes.
async fn design_source(user: AuthUser, State(s): State<AppState>, jar: CookieJar, Query(q): Query<HashMap<String, String>>) -> Result<Response, ApiError> {
    user.require(Action::CertificatesManage)?;
    let mut c = s.db.acquire().await?;
    let edition = edition_param(&mut c, &q, &jar).await?;
    let row: Option<(String, String, Option<Value>)> = sqlx::query_as(r#"SELECT kind::text, locale, design FROM "CertificateTemplate" WHERE id = $1 AND "editionId" = $2"#)
        .bind(q.get("id").map(String::as_str).unwrap_or_default())
        .bind(&edition)
        .fetch_optional(&mut *c)
        .await?;
    let Some((kind, locale, design)) = row else { return Ok(not_found()) };
    let own = design.as_ref().and_then(|d| d["customHtml"].as_str()).map(str::to_string);
    Ok(Json(json!({ "html": own.unwrap_or_else(|| certificate_design::HTML.to_string()), "words": certificate_design::usual_words(&kind, &locale) })).into_response())
}

async fn upload_background(user: AuthUser, State(s): State<AppState>, mut mp: Multipart) -> Result<Response, ApiError> {
    user.require(Action::CertificatesManage)?;
    let mut file = None;
    let mut template = "-".to_string();
    loop {
        let field = match mp.next_field().await {
            Ok(Some(f)) => f,
            Ok(None) => break,
            Err(_) => return Ok(key_err(StatusCode::PAYLOAD_TOO_LARGE, "tooLarge")),
        };
        match field.name() {
            Some("file") => {
                let mime = field.content_type().unwrap_or("").to_ascii_lowercase();
                let name = field.file_name().unwrap_or("").to_string();
                let Ok(data) = field.bytes().await else { return Ok(key_err(StatusCode::PAYLOAD_TOO_LARGE, "tooLarge")) };
                file = Some((mime, name, data));
            }
            Some("id") => template = field.text().await.unwrap_or_else(|_| "-".into()),
            _ => {}
        }
    }
    let Some((mime, name, data)) = file.filter(|f| !f.2.is_empty()) else { return Ok(invalid()) };
    if !["image/png", "image/jpeg", "image/webp"].contains(&mime.as_str()) {
        return Ok(key_err(StatusCode::UNPROCESSABLE_ENTITY, "badType"));
    }
    if data.len() > BACKGROUND_MAX {
        return Ok(key_err(StatusCode::PAYLOAD_TOO_LARGE, "tooLarge"));
    }
    if !image_matches(&data, &mime) {
        return Ok(key_err(StatusCode::UNPROCESSABLE_ENTITY, "badType"));
    }
    // Same layout as the Next.js local storage, served as /uploads/...
    let safe: String = name.chars().map(|c| if c.is_ascii_alphanumeric() || "._-".contains(c) { c } else { '-' }).collect();
    let safe: String = safe.trim_matches('-').chars().rev().take(60).collect::<Vec<_>>().into_iter().rev().collect();
    let safe = if safe.is_empty() { "file".to_string() } else { safe };
    let rel = format!("uploads/certificate-backgrounds/{}-{safe}", new_id());
    let abs = std::path::Path::new("public").join(&rel);
    if let Some(dir) = abs.parent() {
        tokio::fs::create_dir_all(dir).await.map_err(anyhow_as_bad)?;
    }
    tokio::fs::write(&abs, &data).await.map_err(anyhow_as_bad)?;
    let url = format!("/{rel}");
    let mut c = s.db.acquire().await?;
    log(&mut c, &user, None, "certificateTemplate.background", ("CertificateTemplate", &template), None, Some(json!({ "url": url }))).await?;
    Ok(Json(json!({ "ok": true, "url": url })).into_response())
}

fn anyhow_as_bad(e: std::io::Error) -> ApiError {
    tracing::error!(error = %e, "could not store upload");
    ApiError::BadRequest("invalid")
}

/// (kind, locale, name, isDefault, certificates using it) of a template in the current edition.
async fn template_info(c: &mut PgConnection, id: &str, edition: &str) -> Result<Option<(String, String, String, bool, i64)>, sqlx::Error> {
    sqlx::query_as(
        r#"SELECT kind::text, locale, name, "isDefault", (SELECT COUNT(*) FROM "Certificate" t WHERE t."templateId" = m.id)
           FROM "CertificateTemplate" m WHERE id = $1 AND "editionId" = $2 FOR UPDATE"#,
    )
    .bind(id)
    .bind(edition)
    .fetch_optional(c)
    .await
}

async fn duplicate_template(user: AuthUser, State(s): State<AppState>, jar: CookieJar, Path(id): Path<String>) -> Result<Response, ApiError> {
    user.require(Action::CertificatesManage)?;
    let mut tx = s.db.begin().await?;
    let Some(edition) = current_edition(&mut tx, &jar).await? else { return Ok(no_edition()) };
    if template_info(&mut tx, &id, &edition).await?.is_none() {
        return Ok(not_found());
    }
    let copy = new_id();
    sqlx::query(
        r#"INSERT INTO "CertificateTemplate" (id, "editionId", kind, locale, name, "pageSize", orientation, "backgroundUrl", html, css, design, "isDefault")
           SELECT $2, "editionId", kind, locale, name || ' (copy)', "pageSize", orientation, "backgroundUrl", html, css, design, false FROM "CertificateTemplate" WHERE id = $1"#,
    )
    .bind(&id)
    .bind(&copy)
    .execute(&mut *tx)
    .await?;
    log(&mut tx, &user, Some(&edition), "certificateTemplate.create", ("CertificateTemplate", &copy), None, Some(json!({ "from": id }))).await?;
    tx.commit().await?;
    Ok(ok_id(&copy).into_response())
}

async fn set_default_template(user: AuthUser, State(s): State<AppState>, jar: CookieJar, Path(id): Path<String>) -> Result<Response, ApiError> {
    user.require(Action::CertificatesManage)?;
    let mut tx = s.db.begin().await?;
    let Some(edition) = current_edition(&mut tx, &jar).await? else { return Ok(no_edition()) };
    let Some((kind, locale, ..)) = template_info(&mut tx, &id, &edition).await? else { return Ok(not_found()) };
    if !is_kind(&kind) || !matches!(locale.as_str(), "en" | "ta") {
        return Ok(invalid());
    }
    sqlx::query(r#"UPDATE "CertificateTemplate" SET "isDefault" = (id = $1) WHERE "editionId" = $2 AND kind::text = $3 AND locale = $4"#)
        .bind(&id)
        .bind(&edition)
        .bind(&kind)
        .bind(&locale)
        .execute(&mut *tx)
        .await?;
    log(&mut tx, &user, Some(&edition), "certificateTemplate.setDefault", ("CertificateTemplate", &id), None, None).await?;
    tx.commit().await?;
    Ok(ok().into_response())
}

async fn delete_template(user: AuthUser, State(s): State<AppState>, jar: CookieJar, Path(id): Path<String>) -> Result<Response, ApiError> {
    user.require(Action::CertificatesManage)?;
    let mut tx = s.db.begin().await?;
    let Some(edition) = current_edition(&mut tx, &jar).await? else { return Ok(no_edition()) };
    let Some((_, _, name, is_default, used)) = template_info(&mut tx, &id, &edition).await? else { return Ok(not_found()) };
    if is_default {
        return Ok(conflict("isDefault"));
    }
    if used > 0 {
        return Ok(conflict("inUse"));
    }
    sqlx::query(r#"DELETE FROM "CertificateTemplate" WHERE id = $1"#).bind(&id).execute(&mut *tx).await?;
    log(&mut tx, &user, Some(&edition), "certificateTemplate.delete", ("CertificateTemplate", &id), Some(json!({ "name": name })), None).await?;
    tx.commit().await?;
    Ok(ok().into_response())
}

// ───────────────────────── queries ─────────────────────────

async fn edition_param(c: &mut PgConnection, q: &HashMap<String, String>, jar: &CookieJar) -> Result<String, sqlx::Error> {
    Ok(match q.get("editionId") {
        Some(id) => id.clone(),
        None => current_edition(c, jar).await?.unwrap_or_default(),
    })
}

async fn find(user: AuthUser, State(s): State<AppState>, jar: CookieJar, Query(q): Query<HashMap<String, String>>) -> Result<Response, ApiError> {
    user.require(Action::CertificatesManage)?;
    let kind = q.get("kind").map(String::as_str).unwrap_or_default();
    let scope = q.get("scopeType").map(String::as_str).unwrap_or("all");
    if !is_kind(kind) || !matches!(scope, "all" | "category" | "competition") {
        return Ok(invalid());
    }
    let mut c = s.db.acquire().await?;
    let edition = edition_param(&mut c, &q, &jar).await?;
    let ids: Option<Vec<String>> = q.get("participationIds").map(|v| v.split(',').filter(|s| !s.is_empty()).map(str::to_string).collect());
    let flag = |k: &str| q.get(k).is_some_and(|v| v == "true" || v == "1");
    let f = Filter {
        edition: &edition,
        kind,
        scope: (scope, q.get("scopeId").map(String::as_str).unwrap_or_default()),
        only_unprinted: flag("onlyUnprinted"),
        include_absent: flag("includeAbsent"),
        ids: ids.as_deref(),
    };
    let list: Vec<Value> = candidates(&mut c, f)
        .await?
        .into_iter()
        .map(|c| json!({ "participationId": c.participation_id, "entryId": c.entry_id, "place": c.place, "entryLocale": c.entry_locale }))
        .collect();
    Ok(Json(list).into_response())
}

async fn scope_options(user: AuthUser, State(s): State<AppState>, jar: CookieJar, Query(q): Query<HashMap<String, String>>) -> Result<Response, ApiError> {
    user.require(Action::CertificatesManage)?;
    let mut c = s.db.acquire().await?;
    let edition = edition_param(&mut c, &q, &jar).await?;
    let out: Value = sqlx::query_scalar(
        r#"SELECT json_build_object(
             'categories', COALESCE((SELECT json_agg(json_build_object('id', a.id, 'name', a.name, 'nameTa', a."nameTa",
                 'competitions', COALESCE((SELECT json_agg(json_build_object('id', k.id, 'name', k.name, 'nameTa', k."nameTa") ORDER BY k."sortOrder")
                                           FROM "Competition" k WHERE k."ageCategoryId" = a.id), '[]'::json)) ORDER BY a."sortOrder")
               FROM "AgeCategory" a WHERE a."editionId" = $1), '[]'::json),
             'includeAbsent', COALESCE((SELECT "participationCertsForAbsent" FROM "Edition" WHERE id = $1), false))"#,
    )
    .bind(&edition)
    .fetch_one(&mut *c)
    .await?;
    Ok(Json(out).into_response())
}

async fn list_batches(user: AuthUser, State(s): State<AppState>, jar: CookieJar, Query(q): Query<HashMap<String, String>>) -> Result<Response, ApiError> {
    user.require(Action::CertificatesManage)?;
    let mut c = s.db.acquire().await?;
    let edition = edition_param(&mut c, &q, &jar).await?;
    let rows = sqlx::query(
        r#"SELECT b.id, b.label, b.kind::text AS kind, b.count, b."createdAt",
                  COALESCE(MIN(t."printCount"), 0) > 0 AS printed, COALESCE(MAX(t."printCount"), 0) AS runs
           FROM "CertificateBatch" b LEFT JOIN "Certificate" t ON t."batchId" = b.id
           WHERE b."editionId" = $1 GROUP BY b.id ORDER BY b."createdAt" DESC LIMIT 100"#,
    )
    .bind(&edition)
    .fetch_all(&mut *c)
    .await?;
    let ids: Vec<String> = rows.iter().map(|r| r.get("id")).collect();
    let logs: Vec<(String, NaiveDateTime, Option<String>, String)> = sqlx::query_as(
        r#"SELECT "entityId", at, "actorName", action FROM "AuditLog"
           WHERE "entityType" = 'CertificateBatch' AND "entityId" = ANY($1) AND action IN ('certificate.batch.print', 'certificate.batch.create')
           ORDER BY at DESC"#,
    )
    .bind(&ids)
    .fetch_all(&mut *c)
    .await?;
    let out: Vec<Value> = rows
        .iter()
        .map(|r| {
            let id: String = r.get("id");
            let log: Vec<Value> = logs
                .iter()
                .filter(|l| l.0 == id)
                .map(|l| json!({ "at": iso(l.1), "actor": l.2.as_deref().unwrap_or("-"), "action": l.3 }))
                .collect();
            json!({
                "id": id,
                "label": r.get::<Option<String>, _>("label"),
                "kind": r.get::<String, _>("kind"),
                "count": r.get::<i32, _>("count"),
                "createdAt": iso(r.get("createdAt")),
                "printed": r.get::<bool, _>("printed"),
                "printRuns": r.get::<i32, _>("runs"),
                "log": log,
            })
        })
        .collect();
    Ok(Json(out).into_response())
}

const TEMPLATE_JSON: &str = r#"json_build_object('id', m.id, 'editionId', m."editionId", 'kind', m.kind, 'locale', m.locale, 'name', m.name,
    'pageSize', m."pageSize", 'orientation', m.orientation, 'backgroundUrl', m."backgroundUrl", 'html', m.html, 'css', m.css, 'design', m.design, 'isDefault', m."isDefault""#;

async fn list_templates(user: AuthUser, State(s): State<AppState>, jar: CookieJar, Query(q): Query<HashMap<String, String>>) -> Result<Response, ApiError> {
    user.require(Action::CertificatesManage)?;
    let mut c = s.db.acquire().await?;
    let edition = edition_param(&mut c, &q, &jar).await?;
    let sql = format!(
        r#"SELECT {TEMPLATE_JSON}, '_count', json_build_object('certificates', (SELECT COUNT(*) FROM "Certificate" t WHERE t."templateId" = m.id)))
           FROM "CertificateTemplate" m WHERE m."editionId" = $1 ORDER BY m.kind, m.locale, m.name"#
    );
    let list: Vec<Value> = sqlx::query_scalar(sqlx::AssertSqlSafe(sql)).bind(&edition).fetch_all(&mut *c).await?;
    Ok(Json(list).into_response())
}

async fn get_template(user: AuthUser, State(s): State<AppState>, jar: CookieJar, Query(q): Query<HashMap<String, String>>) -> Result<Response, ApiError> {
    user.require(Action::CertificatesManage)?;
    let mut c = s.db.acquire().await?;
    let edition = edition_param(&mut c, &q, &jar).await?;
    let sql = format!(r#"SELECT {TEMPLATE_JSON}) FROM "CertificateTemplate" m WHERE m.id = $1 AND m."editionId" = $2"#);
    let one: Option<Value> = sqlx::query_scalar(sqlx::AssertSqlSafe(sql))
        .bind(q.get("id").map(String::as_str).unwrap_or_default())
        .bind(&edition)
        .fetch_optional(&mut *c)
        .await?;
    Ok(one.map(|v| Json(v).into_response()).unwrap_or_else(not_found))
}

/// Public: what the QR code on a certificate leads to.
async fn verification(State(s): State<AppState>, Query(q): Query<HashMap<String, String>>) -> Result<Response, ApiError> {
    let out: Option<Value> = sqlx::query_scalar(
        r#"SELECT json_build_object('serial', t.serial, 'kind', t.kind, 'place', t.place,
             'entry', json_build_object(
               'person', json_build_object('firstName', p."firstName", 'lastName', p."lastName", 'firstNameTa', p."firstNameTa", 'lastNameTa', p."lastNameTa"),
               'ageCategory', json_build_object('name', a.name, 'nameTa', a."nameTa"),
               'edition', json_build_object('year', e.year, 'name', e.name, 'nameTa', e."nameTa")),
             'participation', CASE WHEN q.id IS NULL THEN NULL ELSE json_build_object('competition', json_build_object('name', k.name, 'nameTa', k."nameTa")) END)
           FROM "Certificate" t JOIN "Entry" n ON n.id = t."entryId" JOIN "Person" p ON p.id = n."personId"
           JOIN "AgeCategory" a ON a.id = n."ageCategoryId" JOIN "Edition" e ON e.id = n."editionId"
           LEFT JOIN "Participation" q ON q.id = t."participationId" LEFT JOIN "Competition" k ON k.id = q."competitionId"
           WHERE t."verifyCode" = $1"#,
    )
    .bind(q.get("code").map(String::as_str).unwrap_or_default())
    .fetch_optional(&s.db)
    .await?;
    Ok(out.map(|v| Json(v).into_response()).unwrap_or_else(not_found))
}

// ───────────────────────── downloads ─────────────────────────

async fn render_pdf(html: String) -> Result<Vec<u8>, Response> {
    pdf::render(html).await.map_err(|e| {
        tracing::error!(error = %format!("{e:#}"), "certificate pdf failed");
        key_err(StatusCode::INTERNAL_SERVER_ERROR, "pdfFailed")
    })
}

fn download(content_type: &'static str, name: String, bytes: Vec<u8>) -> Response {
    (
        [
            (header::CONTENT_TYPE, content_type.to_string()),
            (header::CONTENT_DISPOSITION, format!("attachment; filename=\"{name}\"")),
            (header::CACHE_CONTROL, "no-store".to_string()),
        ],
        bytes,
    )
        .into_response()
}

async fn batch_pdf(user: AuthUser, State(s): State<AppState>, Path(id): Path<String>, Query(q): Query<HashMap<String, String>>) -> Result<Response, ApiError> {
    user.require(Action::CertificatesManage)?;
    let (label, html) = {
        let mut c = s.db.acquire().await?;
        let label: Option<Option<String>> = sqlx::query_scalar(r#"SELECT label FROM "CertificateBatch" WHERE id = $1"#).bind(&id).fetch_optional(&mut *c).await?;
        let Some(label) = label else { return Ok(not_found()) };
        let Some(html) = batch_document(&mut c, &id).await? else { return Ok(not_found()) };
        (label, html)
    };
    Ok(match render_pdf(html).await {
        Ok(bytes) => {
            let mut res = download("application/pdf", format!("{}.pdf", file_stem(label.as_deref(), "certificates")), bytes);
            // `?inline=1` opens it in the browser's PDF viewer, to print from there.
            if q.contains_key("inline") {
                res.headers_mut().insert(header::CONTENT_DISPOSITION, HeaderValue::from_static("inline"));
            }
            res
        }
        Err(r) => r,
    })
}

/// One PDF per batch (a run over 50 certificates is several batches). PDFs are stored, not deflated.
async fn zip_batches(user: AuthUser, State(s): State<AppState>, jar: CookieJar, Query(q): Query<HashMap<String, String>>) -> Result<Response, ApiError> {
    user.require(Action::CertificatesManage)?;
    let mut ids: Vec<String> = q.get("ids").map(String::as_str).unwrap_or_default().split(',').map(str::trim).filter(|s| !s.is_empty()).map(str::to_string).collect();
    ids.sort();
    ids.dedup();
    let mut c = s.db.acquire().await?;
    let Some(edition) = current_edition(&mut c, &jar).await? else { return Ok(no_edition()) };
    if ids.is_empty() || ids.len() > MAX_ZIP_BATCHES {
        return Ok(key_err(StatusCode::BAD_REQUEST, "badRequest"));
    }
    let batches: Vec<(String, Option<String>)> =
        sqlx::query_as(r#"SELECT id, label FROM "CertificateBatch" WHERE id = ANY($1) AND "editionId" = $2 ORDER BY "createdAt""#)
            .bind(&ids)
            .bind(&edition)
            .fetch_all(&mut *c)
            .await?;
    if batches.len() != ids.len() {
        return Ok(not_found());
    }
    let mut zip = zip::ZipWriter::new(Cursor::new(Vec::new()));
    let stored = zip::write::SimpleFileOptions::default().compression_method(zip::CompressionMethod::Stored);
    for (n, (id, label)) in batches.iter().enumerate() {
        let Some(html) = batch_document(&mut c, id).await? else { return Ok(not_found()) };
        let bytes = match render_pdf(html).await {
            Ok(b) => b,
            Err(r) => return Ok(r),
        };
        let name = format!("{:02}-{}.pdf", n + 1, file_stem(label.as_deref(), "certificates"));
        if zip.start_file(name, stored).is_err() || zip.write_all(&bytes).is_err() {
            return Ok(key_err(StatusCode::INTERNAL_SERVER_ERROR, "pdfFailed"));
        }
    }
    let Ok(done) = zip.finish() else { return Ok(key_err(StatusCode::INTERNAL_SERVER_ERROR, "pdfFailed")) };
    let first = batches.first().and_then(|b| b.1.as_deref());
    let base = parse_run_label(first).map(|r| r.base).filter(|b| !b.is_empty());
    let name = file_stem(base.as_deref().or(first), "certificates");
    Ok(download("application/zip", format!("{name}.zip"), done.into_inner()))
}
