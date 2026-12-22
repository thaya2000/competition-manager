//! Registration import wizard: src/server/actions/import.ts, src/server/services/importer.ts (+ registerEntry from
//! registrationCore.ts) and the route handlers api/import/{parse,template,report/[batchId]}.
use std::collections::{BTreeMap, HashMap, HashSet};

use axum::{
    Json, Router,
    body::Bytes,
    extract::{DefaultBodyLimit, Multipart, Path, State},
    http::{StatusCode, header},
    response::{IntoResponse, Response},
    routing::{get, post},
};
use axum_extra::extract::CookieJar;
use chrono::NaiveDate;
use serde_json::{Map, Value, json};
use sqlx::{PgConnection, Row};

use super::{AppState, guard::csrf_guarded};
use crate::{
    audit::{self, Actor, AuditEntry},
    auth::{permissions::Action, session::AuthUser},
    domain::{
        duplicates::normalize_name,
        import::{
            headers::guess_mapping,
            match_rows::{KnownPerson, match_people, status_from_candidates},
            resolve::{CategoryRef, CompetitionRef},
            types::{IMPORT_FIELDS, ImportRowResult, RawRow, RowDecision, RowStatus, Strength, CandidateRef},
            validate::{ValidationContext, validate_row},
        },
        index_number::{IndexParts, SequenceScope, format_index_number, sequence_key},
    },
    error::ApiError,
    http::new_id,
};

#[path = "import_files.rs"]
mod files;

const CHUNK_SIZE: usize = 200;
const SPREADSHEET: &str = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

pub fn routes() -> Router<AppState> {
    let json_limit = DefaultBodyLimit::max(8 * 1024 * 1024);
    csrf_guarded(
        Router::new()
            .route("/api/import/validate-rows-action", post(validate_rows_action).layer(json_limit.clone()))
            .route("/api/import/start-import-action", post(start_import_action))
            .route("/api/import/commit-chunk-action", post(commit_chunk_action).layer(json_limit))
            .route("/api/import/finish-import-action", post(finish_import_action))
            .route(
                "/api/import/parse",
                post(import_parse).layer(DefaultBodyLimit::max(files::MAX_BYTES + 256 * 1024)),
            )
            .route("/api/import/batches", get(batches))
            .route("/api/import/template", get(import_template))
            .route("/api/import/report/{batch_id}", get(import_report)),
    )
}

// ───────────────────────── shared helpers ─────────────────────────

fn actor(u: &AuthUser) -> Actor {
    Actor { kind: "user", id: Some(u.id.clone()), name: Some(u.name.clone()) }
}

fn key_err(status: StatusCode, key: &str) -> Response {
    (status, Json(json!({ "ok": false, "error": key }))).into_response()
}

fn validation() -> Response {
    key_err(StatusCode::UNPROCESSABLE_ENTITY, "validation")
}
fn no_edition() -> Response {
    key_err(StatusCode::NOT_FOUND, "noEdition")
}
fn failed(e: &sqlx::Error) -> Response {
    tracing::error!(error = %e, "import failed");
    key_err(StatusCode::INTERNAL_SERVER_ERROR, "failed")
}

/// JS string length (UTF-16 code units), as zod `.max` counts it.
fn jslen(s: &str) -> usize {
    s.encode_utf16().count()
}

struct Edition {
    id: String,
    year: i32,
    status: String,
    index_pattern: String,
    scope: SequenceScope,
}

/// Current edition: `cm_edition` cookie, else newest non-archived, else newest (src/lib/edition.ts).
async fn current_edition(c: &mut PgConnection, jar: &CookieJar) -> Result<Option<Edition>, sqlx::Error> {
    const COLS: &str = r#"id, year, status::text AS status, "indexPattern" AS pattern, "sequenceScope"::text AS scope"#;
    let map = |r: sqlx::postgres::PgRow| Edition {
        id: r.get("id"),
        year: r.get("year"),
        status: r.get("status"),
        index_pattern: r.get("pattern"),
        scope: if r.get::<String, _>("scope") == "EDITION" { SequenceScope::Edition } else { SequenceScope::Category },
    };
    if let Some(ck) = jar.get("cm_edition") {
        let q = format!(r#"SELECT {COLS} FROM "Edition" WHERE id=$1"#);
        if let Some(r) = sqlx::query(sqlx::AssertSqlSafe(q.clone())).bind(ck.value()).fetch_optional(&mut *c).await? {
            return Ok(Some(map(r)));
        }
    }
    let q = format!(r#"SELECT {COLS} FROM "Edition" ORDER BY year DESC"#);
    let all: Vec<Edition> = sqlx::query(sqlx::AssertSqlSafe(q.clone())).fetch_all(c).await?.into_iter().map(map).collect();
    let pos = all.iter().position(|e| e.status != "ARCHIVED").or(if all.is_empty() { None } else { Some(0) });
    Ok(pos.map(|i| all.into_iter().nth(i).unwrap()))
}

fn body_json(b: &Bytes) -> Value {
    serde_json::from_slice(b).unwrap_or(Value::Null)
}

/// zod `z.number().int().min(lo).max(hi)`
fn int_in(v: Option<&Value>, lo: i64, hi: i64) -> Option<i64> {
    let n = v?.as_number()?;
    let i = if let Some(i) = n.as_i64() {
        i
    } else {
        let f = n.as_f64()?;
        if f.fract() != 0.0 || !f.is_finite() { return None }
        f as i64
    };
    (lo..=hi).contains(&i).then_some(i)
}

/// zod rawRow: every field `string().max(1000).default("")`; unknown keys are dropped.
fn parse_raw(v: Option<&Value>) -> Option<RawRow> {
    let o = v?.as_object()?;
    let mut raw = RawRow::default();
    for f in IMPORT_FIELDS {
        let name = serde_json::to_value(f).ok()?.as_str()?.to_string();
        match o.get(&name) {
            None => {}
            Some(Value::String(s)) if jslen(s) <= 1000 => raw.set(f, s.clone()),
            Some(_) => return None,
        }
    }
    Some(raw)
}

fn parse_decision(v: Option<&Value>) -> Option<RowDecision> {
    let o = v?.as_object()?;
    match o.get("kind")?.as_str()? {
        "new" => Some(RowDecision::New),
        "person" => {
            let id = o.get("personId")?.as_str()?;
            (!id.is_empty()).then(|| RowDecision::Person { person_id: id.to_string() })
        }
        "row" => Some(RowDecision::Row { row_index: int_in(o.get("rowIndex"), 0, 1_000_000)? as usize }),
        _ => None,
    }
}

fn parse_rows(v: Option<&Value>, with_decision: bool) -> Option<Vec<(usize, RawRow, Option<RowDecision>)>> {
    let arr = v?.as_array()?;
    if arr.is_empty() || arr.len() > CHUNK_SIZE {
        return None;
    }
    arr.iter()
        .map(|r| {
            let index = int_in(r.get("index"), 0, 1_000_000)? as usize;
            let raw = parse_raw(r.get("raw"))?;
            let decision = if with_decision { Some(parse_decision(r.get("decision"))?) } else { None };
            Some((index, raw, decision))
        })
        .collect()
}

struct Lookups {
    categories: Vec<CategoryRef>,
    competitions: Vec<CompetitionRef>,
}

async fn load_lookups(c: &mut PgConnection, edition_id: &str) -> Result<Lookups, sqlx::Error> {
    let categories = sqlx::query(r#"SELECT id, code, name, "nameTa" FROM "AgeCategory" WHERE "editionId"=$1 ORDER BY "sortOrder", id"#)
        .bind(edition_id)
        .fetch_all(&mut *c)
        .await?
        .into_iter()
        .map(|r| CategoryRef { id: r.get("id"), code: r.get("code"), name: r.get("name"), name_ta: r.get("nameTa") })
        .collect();
    let competitions = sqlx::query(
        r#"SELECT p.id, p."ageCategoryId", p.code, p.name, p."nameTa" FROM "Competition" p
           JOIN "AgeCategory" a ON a.id = p."ageCategoryId" WHERE a."editionId"=$1 ORDER BY p."sortOrder", p.id"#,
    )
    .bind(edition_id)
    .fetch_all(&mut *c)
    .await?
    .into_iter()
    .map(|r| CompetitionRef { id: r.get("id"), age_category_id: r.get("ageCategoryId"), code: r.get("code"), name: r.get("name"), name_ta: r.get("nameTa") })
    .collect();
    Ok(Lookups { categories, competitions })
}

fn ctx_of(l: &Lookups) -> ValidationContext {
    ValidationContext { categories: l.categories.clone(), competitions: l.competitions.clone(), today: None }
}

fn parse_iso(s: &str) -> Option<NaiveDate> {
    NaiveDate::parse_from_str(s, "%Y-%m-%d").ok()
}

// ───────────────────────── validate-rows-action ─────────────────────────

async fn validate_rows_action(user: AuthUser, State(s): State<AppState>, jar: CookieJar, body: Bytes) -> Result<Response, ApiError> {
    let b = body_json(&body);
    let Some(rows) = parse_rows(b.get("rows"), false) else { return Ok(validation()) };
    user.require(Action::RegistrationWrite)?;
    let mut conn = s.db.acquire().await?;
    let Some(edition) = current_edition(&mut conn, &jar).await? else { return Ok(no_edition()) };
    let rows: Vec<(usize, RawRow)> = rows.into_iter().map(|(i, r, _)| (i, r)).collect();
    match preview_rows(&mut conn, &edition.id, rows).await {
        Ok(out) => Ok(Json(json!({ "ok": true, "rows": out })).into_response()),
        Err(e) => Ok(failed(&e)),
    }
}

/// Validates rows and matches them against existing people (importer.ts `previewRows`).
async fn preview_rows(c: &mut PgConnection, edition_id: &str, rows: Vec<(usize, RawRow)>) -> Result<Vec<ImportRowResult>, sqlx::Error> {
    let lookups = load_lookups(c, edition_id).await?;
    let ctx = ctx_of(&lookups);
    let validated: Vec<_> = rows.into_iter().map(|(i, raw)| { let v = validate_row(&raw, &ctx); (i, raw, v) }).collect();

    let mut dobs: Vec<NaiveDate> = Vec::new();
    let mut phones: Vec<String> = Vec::new();
    let mut lasts: Vec<String> = Vec::new();
    for (_, _, v) in &validated {
        if let Some(x) = &v.values {
            if let Some(d) = parse_iso(&x.date_of_birth) { if !dobs.contains(&d) { dobs.push(d) } }
            if !x.phone.is_empty() && !phones.contains(&x.phone) { phones.push(x.phone.clone()) }
            let n = normalize_name(&x.last_name);
            if !lasts.contains(&n) { lasts.push(n) }
        }
    }
    let mut known: Vec<KnownPerson> = Vec::new();
    let mut registered: HashSet<String> = HashSet::new();
    if validated.iter().any(|(_, _, v)| v.values.is_some()) {
        let people = sqlx::query(
            r#"SELECT p.id, p."firstName", p."lastName", p."dateOfBirth"::text AS dob, p.phone,
                      (SELECT e.school FROM "Entry" e WHERE e."personId" = p.id ORDER BY e."createdAt" DESC LIMIT 1) AS school,
                      EXISTS (SELECT 1 FROM "Entry" e WHERE e."personId" = p.id AND e."editionId" = $1) AS registered
               FROM "Person" p
               WHERE p."dateOfBirth" = ANY($2::date[]) OR p."lastNameNorm" = ANY($3::text[])
                  OR (cardinality($4::text[]) > 0 AND p.phone = ANY($4::text[]))
               ORDER BY p."createdAt", p.id"#,
        )
        .bind(edition_id)
        .bind(&dobs)
        .bind(&lasts)
        .bind(&phones)
        .fetch_all(&mut *c)
        .await?;
        for r in people {
            let id: String = r.get("id");
            if r.get::<bool, _>("registered") { registered.insert(id.clone()); }
            known.push(KnownPerson {
                id,
                first_name: r.get("firstName"),
                last_name: r.get("lastName"),
                date_of_birth: r.get("dob"),
                phone: r.get("phone"),
                school: r.get("school"),
            });
        }
    }

    Ok(validated
        .into_iter()
        .map(|(index, raw, v)| {
            let Some(values) = v.values else {
                return ImportRowResult { index, raw, status: RowStatus::Error, issues: v.issues, values: None, candidates: vec![], already_registered: false };
            };
            let candidates = match_people(&values, &known);
            let status = status_from_candidates(&candidates);
            let already = candidates
                .iter()
                .find(|c| c.strength == Strength::Exact)
                .is_some_and(|c| matches!(&c.ref_, CandidateRef::Person { person_id } if registered.contains(person_id)));
            ImportRowResult { index, raw, status, issues: vec![], values: Some(values), candidates, already_registered: already }
        })
        .collect())
}

// ───────────────────────── start-import-action ─────────────────────────

/// The five latest imports of the current edition.
async fn batches(user: AuthUser, State(s): State<AppState>, jar: CookieJar) -> Result<Json<Value>, ApiError> {
    user.require(Action::RegistrationWrite)?;
    let mut c = s.db.acquire().await?;
    let edition = current_edition(&mut c, &jar).await?.map(|e| e.id).unwrap_or_default();
    let rows = sqlx::query(
        r#"SELECT id, "fileName", "createdCount", "skippedCount", to_char("createdAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS created
           FROM "ImportBatch" WHERE "editionId" = $1 ORDER BY "createdAt" DESC LIMIT 5"#,
    )
    .bind(&edition)
    .fetch_all(&mut *c)
    .await?;
    let items: Vec<Value> = rows
        .iter()
        .map(|r| {
            json!({ "id": r.get::<String, _>("id"), "fileName": r.get::<String, _>("fileName"), "createdAt": r.get::<String, _>("created"),
                "createdCount": r.get::<i32, _>("createdCount"), "skippedCount": r.get::<i32, _>("skippedCount") })
        })
        .collect();
    Ok(Json(json!({ "items": items })))
}

async fn find_batch_by_hash(c: &mut PgConnection, edition_id: &str, hash: &str) -> Result<Option<(String, String)>, sqlx::Error> {
    let r = sqlx::query(
        r#"SELECT id, COALESCE(report->>'status', 'RUNNING') AS status FROM "ImportBatch"
           WHERE "editionId"=$1 AND report->>'fileHash' = $2 ORDER BY "createdAt" DESC LIMIT 1"#,
    )
    .bind(edition_id)
    .bind(hash)
    .fetch_optional(c)
    .await?;
    Ok(r.map(|r| (r.get("id"), r.get("status"))))
}

fn status_word(s: &str) -> &'static str {
    if s == "DONE" { "DONE" } else { "RUNNING" }
}

async fn start_import_action(user: AuthUser, State(s): State<AppState>, jar: CookieJar, body: Bytes) -> Result<Response, ApiError> {
    let b = body_json(&body);
    let file_name = b.get("fileName").and_then(Value::as_str).filter(|n| (1..=255).contains(&jslen(n))).map(str::to_string);
    let file_hash = b
        .get("fileHash")
        .and_then(Value::as_str)
        .filter(|h| h.len() == 64 && h.bytes().all(|c| c.is_ascii_digit() || (b'a'..=b'f').contains(&c)))
        .map(str::to_string);
    let row_count = int_in(b.get("rowCount"), 1, 20_000);
    let (Some(file_name), Some(file_hash), Some(row_count)) = (file_name, file_hash, row_count) else { return Ok(validation()) };
    user.require(Action::RegistrationWrite)?;

    let mut tx = s.db.begin().await?;
    let Some(edition) = current_edition(&mut tx, &jar).await? else { return Ok(no_edition()) };
    if edition.status == "ARCHIVED" {
        return Ok(key_err(StatusCode::CONFLICT, "archived"));
    }
    if let Some((id, status)) = find_batch_by_hash(&mut tx, &edition.id, &file_hash).await? {
        return Ok(Json(json!({ "ok": true, "batchId": id, "existing": status_word(&status) })).into_response());
    }
    let id = new_id();
    sqlx::query(r#"INSERT INTO "ImportBatch" (id, "editionId", "fileName", "rowCount", "createdById", report) VALUES ($1,$2,$3,$4,$5,$6)"#)
        .bind(&id)
        .bind(&edition.id)
        .bind(&file_name)
        .bind(row_count as i32)
        .bind(&user.id)
        .bind(json!({ "fileHash": file_hash, "status": "RUNNING", "rows": [] }))
        .execute(&mut *tx)
        .await?;
    audit::write(
        &mut tx,
        AuditEntry {
            actor: actor(&user),
            action: "import.start",
            entity_type: "ImportBatch",
            entity_id: &id,
            edition_id: Some(&edition.id),
            before: None,
            after: Some(json!({ "fileName": file_name, "rowCount": row_count, "fileHash": file_hash })),
            reason: None,
            ip: None,
        },
    )
    .await?;
    tx.commit().await?;
    Ok(Json(json!({ "ok": true, "batchId": id, "existing": null })).into_response())
}

// ───────────────────────── commit-chunk-action ─────────────────────────

/// What `personInputFor` produces; `None` is TS `undefined`.
struct PersonInput {
    first_name: String,
    last_name: String,
    first_name_ta: Option<String>,
    last_name_ta: Option<String>,
    date_of_birth: String,
    phone: Option<String>,
    guardian_name: Option<String>,
    guardian_phone: Option<String>,
    address: Option<String>,
}

#[derive(sqlx::FromRow)]
struct PersonRow {
    id: String,
    #[sqlx(rename = "personCode")]
    person_code: String,
    #[sqlx(rename = "firstName")]
    first_name: String,
    #[sqlx(rename = "lastName")]
    last_name: String,
    #[sqlx(rename = "firstNameTa")]
    first_name_ta: Option<String>,
    #[sqlx(rename = "lastNameTa")]
    last_name_ta: Option<String>,
    dob: String,
    address: Option<String>,
    phone: Option<String>,
    email: Option<String>,
    #[sqlx(rename = "guardianName")]
    guardian_name: Option<String>,
    #[sqlx(rename = "guardianPhone")]
    guardian_phone: Option<String>,
    notes: Option<String>,
    #[sqlx(rename = "firstNameNorm")]
    first_name_norm: String,
    #[sqlx(rename = "lastNameNorm")]
    last_name_norm: String,
}

/// An existing person keeps their identity; import data only fills blanks.
fn pick(incoming: &str, current: &Option<String>) -> Option<String> {
    match current {
        Some(c) if !c.is_empty() => Some(c.clone()),
        _ => (!incoming.is_empty()).then(|| incoming.to_string()),
    }
}

fn person_input_for(v: &crate::domain::import::types::NormalizedRow, ex: Option<&PersonRow>) -> PersonInput {
    let none = None;
    let g = |f: fn(&PersonRow) -> &Option<String>| ex.map(f).unwrap_or(&none).clone();
    PersonInput {
        first_name: ex.map(|e| e.first_name.clone()).unwrap_or_else(|| v.first_name.clone()),
        last_name: ex.map(|e| e.last_name.clone()).unwrap_or_else(|| v.last_name.clone()),
        first_name_ta: pick(&v.first_name_ta, &g(|e| &e.first_name_ta)),
        last_name_ta: pick(&v.last_name_ta, &g(|e| &e.last_name_ta)),
        date_of_birth: ex.map(|e| e.dob.clone()).unwrap_or_else(|| v.date_of_birth.clone()),
        phone: pick(&v.phone, &g(|e| &e.phone)),
        guardian_name: pick(&v.guardian_name, &g(|e| &e.guardian_name)),
        guardian_phone: pick(&v.guardian_phone, &g(|e| &e.guardian_phone)),
        address: pick(&v.address, &g(|e| &e.address)),
    }
}

enum Registered {
    Fail(&'static str),
    Ok { index_number: String, person_id: String, person_code: String, created: bool },
}

const PERSON_CODE_LOCK: i64 = 727_001;

async fn allocate_person_code(c: &mut PgConnection) -> Result<String, sqlx::Error> {
    sqlx::query("SELECT pg_advisory_xact_lock($1)").bind(PERSON_CODE_LOCK).execute(&mut *c).await?;
    let max: Option<i32> =
        sqlx::query_scalar(r#"SELECT MAX(CAST(SUBSTRING("personCode" FROM 3) AS INTEGER))::int FROM "Person" WHERE "personCode" ~ '^P-[0-9]+$'"#)
            .fetch_one(c)
            .await?;
    Ok(format!("P-{:05}", max.unwrap_or(0) + 1))
}

/// Atomic: one INSERT .. ON CONFLICT DO UPDATE row-locks the counter (indexNumber.ts `allocateIndex`).
async fn allocate_index(c: &mut PgConnection, e: &Edition, category_id: &str, category_code: &str) -> Result<(String, i32), sqlx::Error> {
    let key = sequence_key(e.scope, category_code);
    let by_cat = e.scope == SequenceScope::Category;
    let sql = format!(
        r#"INSERT INTO "IndexCounter" ("editionId", "scopeKey", "nextValue")
           VALUES ($1, $2, (SELECT COALESCE(MAX("indexSeq"), 0) FROM "Entry" WHERE "editionId" = $1 {}) + 2)
           ON CONFLICT ("editionId", "scopeKey") DO UPDATE SET "nextValue" = "IndexCounter"."nextValue" + 1
           RETURNING ("IndexCounter"."nextValue" - 1)::int AS seq"#,
        if by_cat { r#"AND "ageCategoryId" = $3"# } else { "" }
    );
    let mut q = sqlx::query_scalar::<_, i32>(sqlx::AssertSqlSafe(sql)).bind(&e.id).bind(&key);
    if by_cat {
        q = q.bind(category_id);
    }
    let seq = q.fetch_one(c).await?;
    let number = format_index_number(&e.index_pattern, &IndexParts { year: e.year as i64, category_code: category_code.to_string(), seq: seq as i64 });
    Ok((number, seq))
}

/// Port of registrationCore.ts `registerEntry` (all checks precede the first write).
#[allow(clippy::too_many_arguments)]
async fn register_entry(
    tx: &mut PgConnection,
    user: &AuthUser,
    edition_id: &str,
    batch_id: &str,
    person_id: Option<&str>,
    p: &PersonInput,
    school: &str,
    grade: &str,
    category_id: &str,
    competition_ids: &[String],
) -> Result<Registered, sqlx::Error> {
    let Some(edition) = ({
        // re-read inside the transaction, like the TS
        let r = sqlx::query(r#"SELECT id, year, status::text AS status, "indexPattern" AS pattern, "sequenceScope"::text AS scope FROM "Edition" WHERE id=$1"#)
            .bind(edition_id)
            .fetch_optional(&mut *tx)
            .await?;
        r.map(|r| Edition {
            id: r.get("id"),
            year: r.get("year"),
            status: r.get("status"),
            index_pattern: r.get("pattern"),
            scope: if r.get::<String, _>("scope") == "EDITION" { SequenceScope::Edition } else { SequenceScope::Category },
        })
    }) else {
        return Ok(Registered::Fail("edition"));
    };
    if edition.status == "ARCHIVED" {
        return Ok(Registered::Fail("edition"));
    }
    let Some(category_code) = sqlx::query_scalar::<_, String>(r#"SELECT code FROM "AgeCategory" WHERE id=$1 AND "editionId"=$2"#)
        .bind(category_id)
        .bind(&edition.id)
        .fetch_optional(&mut *tx)
        .await?
    else {
        return Ok(Registered::Fail("category"));
    };

    let mut ids: Vec<String> = Vec::new();
    for id in competition_ids {
        if !ids.contains(id) { ids.push(id.clone()) }
    }
    let found: i64 = sqlx::query_scalar(r#"SELECT count(*) FROM "Competition" WHERE id = ANY($1::text[]) AND "ageCategoryId"=$2"#)
        .bind(&ids)
        .bind(category_id)
        .fetch_one(&mut *tx)
        .await?;
    if found as usize != ids.len() {
        return Ok(Registered::Fail("competitions"));
    }

    let existing: Option<PersonRow> = match person_id {
        Some(id) => fetch_person(tx, id).await?,
        None => None,
    };
    if person_id.is_some() && existing.is_none() {
        return Ok(Registered::Fail("personNotFound"));
    }
    if let Some(ex) = &existing {
        let dup: Option<String> = sqlx::query_scalar(r#"SELECT id FROM "Entry" WHERE "editionId"=$1 AND "personId"=$2"#)
            .bind(&edition.id)
            .bind(&ex.id)
            .fetch_optional(&mut *tx)
            .await?;
        if dup.is_some() {
            return Ok(Registered::Fail("alreadyRegistered"));
        }
    }

    let first_norm = normalize_name(&p.first_name);
    let last_norm = normalize_name(&p.last_name);
    let dob = parse_iso(&p.date_of_birth).unwrap_or_default();
    let person_data = json!({
        "firstName": p.first_name, "lastName": p.last_name, "firstNameTa": p.first_name_ta, "lastNameTa": p.last_name_ta,
        "dateOfBirth": p.date_of_birth, "phone": p.phone, "guardianName": p.guardian_name, "guardianPhone": p.guardian_phone,
        "address": p.address, "firstNameNorm": first_norm, "lastNameNorm": last_norm,
    });

    let (pid, person_code, created);
    if let Some(ex) = existing {
        pid = ex.id.clone();
        person_code = ex.person_code.clone();
        created = false;
        let changed = ex.first_name != p.first_name
            || ex.last_name != p.last_name
            || ex.first_name_ta != p.first_name_ta
            || ex.last_name_ta != p.last_name_ta
            || ex.phone != p.phone
            || ex.guardian_name != p.guardian_name
            || ex.guardian_phone != p.guardian_phone
            || ex.address != p.address
            || ex.dob != p.date_of_birth;
        if changed {
            sqlx::query(
                r#"UPDATE "Person" SET "firstName"=$2, "lastName"=$3, "firstNameTa"=$4, "lastNameTa"=$5, "dateOfBirth"=$6, phone=$7,
                   "guardianName"=$8, "guardianPhone"=$9, address=$10, "firstNameNorm"=$11, "lastNameNorm"=$12, "updatedAt"=now() WHERE id=$1"#,
            )
            .bind(&pid).bind(&p.first_name).bind(&p.last_name).bind(&p.first_name_ta).bind(&p.last_name_ta).bind(dob)
            .bind(&p.phone).bind(&p.guardian_name).bind(&p.guardian_phone).bind(&p.address).bind(&first_norm).bind(&last_norm)
            .execute(&mut *tx)
            .await?;
            let before = json!({
                "id": ex.id, "personCode": ex.person_code, "firstName": ex.first_name, "lastName": ex.last_name,
                "firstNameTa": ex.first_name_ta, "lastNameTa": ex.last_name_ta, "dateOfBirth": ex.dob, "address": ex.address,
                "phone": ex.phone, "email": ex.email, "guardianName": ex.guardian_name, "guardianPhone": ex.guardian_phone,
                "notes": ex.notes, "firstNameNorm": ex.first_name_norm, "lastNameNorm": ex.last_name_norm,
            });
            audit::write(
                tx,
                AuditEntry { actor: actor(user), action: "person.update", entity_type: "Person", entity_id: &pid, edition_id: Some(&edition.id), before: Some(before), after: Some(person_data), reason: None, ip: None },
            )
            .await?;
        }
    } else {
        person_code = allocate_person_code(tx).await?;
        pid = new_id();
        created = true;
        sqlx::query(
            r#"INSERT INTO "Person" (id, "personCode", "firstName", "lastName", "firstNameTa", "lastNameTa", "dateOfBirth", phone,
               "guardianName", "guardianPhone", address, "firstNameNorm", "lastNameNorm", "updatedAt")
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13, now())"#,
        )
        .bind(&pid).bind(&person_code).bind(&p.first_name).bind(&p.last_name).bind(&p.first_name_ta).bind(&p.last_name_ta).bind(dob)
        .bind(&p.phone).bind(&p.guardian_name).bind(&p.guardian_phone).bind(&p.address).bind(&first_norm).bind(&last_norm)
        .execute(&mut *tx)
        .await?;
        let mut after = person_data.as_object().cloned().unwrap_or_default();
        after.insert("personCode".into(), json!(person_code));
        audit::write(
            tx,
            AuditEntry { actor: actor(user), action: "person.create", entity_type: "Person", entity_id: &pid, edition_id: Some(&edition.id), before: None, after: Some(Value::Object(after)), reason: None, ip: None },
        )
        .await?;
    }

    let (index_number, seq) = allocate_index(tx, &edition, category_id, &category_code).await?;
    let entry_id = new_id();
    sqlx::query(
        r#"INSERT INTO "Entry" (id, "editionId", "personId", "ageCategoryId", "indexNumber", "indexSeq", school, grade, "certificateLocale",
           source, "importBatchId", "createdById", "updatedAt")
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'en','IMPORT'::"EntrySource",$9,$10, now())"#,
    )
    .bind(&entry_id).bind(&edition.id).bind(&pid).bind(category_id).bind(&index_number).bind(seq).bind(school).bind(grade)
    .bind(batch_id).bind(&user.id)
    .execute(&mut *tx)
    .await?;
    for cid in &ids {
        sqlx::query(r#"INSERT INTO "Participation" (id, "entryId", "competitionId") VALUES ($1,$2,$3)"#)
            .bind(new_id()).bind(&entry_id).bind(cid)
            .execute(&mut *tx)
            .await?;
    }
    audit::write(
        tx,
        AuditEntry {
            actor: actor(user),
            action: "entry.create",
            entity_type: "Entry",
            entity_id: &entry_id,
            edition_id: Some(&edition.id),
            before: None,
            after: Some(json!({
                "indexNumber": index_number, "personId": pid, "personCode": person_code, "ageCategory": category_code,
                "school": school, "grade": grade, "competitionIds": ids, "source": "IMPORT",
            })),
            reason: None,
            ip: None,
        },
    )
    .await?;
    Ok(Registered::Ok { index_number, person_id: pid, person_code, created })
}

async fn fetch_person(c: &mut PgConnection, id: &str) -> Result<Option<PersonRow>, sqlx::Error> {
    sqlx::query_as::<_, PersonRow>(
        r#"SELECT id, "personCode", "firstName", "lastName", "firstNameTa", "lastNameTa", "dateOfBirth"::text AS dob, address, phone,
           email, "guardianName", "guardianPhone", notes, "firstNameNorm", "lastNameNorm" FROM "Person" WHERE id=$1"#,
    )
    .bind(id)
    .fetch_optional(c)
    .await
}

fn report_row(index: usize, name: &str, outcome: &str, reason: Option<&str>) -> Map<String, Value> {
    let mut m = Map::new();
    m.insert("index".into(), json!(index));
    m.insert("name".into(), json!(name));
    m.insert("outcome".into(), json!(outcome));
    if let Some(r) = reason {
        m.insert("reason".into(), json!(r));
    }
    m
}

enum Chunk {
    BatchMissing,
    Done { rows: Vec<Value>, persons: BTreeMap<i64, String> },
}

#[allow(clippy::too_many_lines)]
async fn commit_chunk(
    s: &AppState,
    user: &AuthUser,
    edition_id: &str,
    batch_id: &str,
    rows: Vec<(usize, RawRow, Option<RowDecision>)>,
    known: HashMap<i64, String>,
) -> Result<Chunk, sqlx::Error> {
    let mut tx = s.db.begin().await?;
    let lookups = load_lookups(&mut tx, edition_id).await?;
    let ctx = ctx_of(&lookups);
    // Row lock: concurrent chunks of one batch must not overwrite each other's report.
    let batch: Option<Value> = sqlx::query_scalar(r#"SELECT report FROM "ImportBatch" WHERE id=$1 AND "editionId"=$2 FOR UPDATE"#)
        .bind(batch_id)
        .bind(edition_id)
        .fetch_optional(&mut *tx)
        .await?
        .map(|r: Option<Value>| r.unwrap_or(Value::Null));
    let Some(report) = batch else { return Ok(Chunk::BatchMissing) };
    let prior: Vec<Value> = report.get("rows").and_then(Value::as_array).cloned().unwrap_or_default();
    let done: HashSet<i64> = prior.iter().filter_map(|r| r.get("index").and_then(Value::as_i64)).collect();
    let mut person_by_row = known;
    for r in &prior {
        if let (Some(i), Some(p)) = (r.get("index").and_then(Value::as_i64), r.get("personId").and_then(Value::as_str)) {
            person_by_row.insert(i, p.to_string());
        }
    }
    let mut out: Vec<Map<String, Value>> = Vec::new();

    for (index, raw, decision) in rows {
        let name = format!("{} {}", raw.first_name, raw.last_name).trim().to_string();
        if done.contains(&(index as i64)) {
            continue; // already committed in an earlier attempt
        }
        let Some(values) = validate_row(&raw, &ctx).values else {
            out.push(report_row(index, &name, "ERROR", Some("invalid")));
            continue;
        };
        let person_id: Option<String> = match decision.unwrap_or(RowDecision::New) {
            RowDecision::New => None,
            RowDecision::Person { person_id } => Some(person_id),
            RowDecision::Row { row_index } => match person_by_row.get(&(row_index as i64)) {
                Some(p) => Some(p.clone()),
                None => {
                    out.push(report_row(index, &name, "SKIPPED", Some("referenceMissing")));
                    continue;
                }
            },
        };
        let existing = match &person_id {
            Some(id) => fetch_person(&mut tx, id).await?,
            None => None,
        };
        let input = person_input_for(&values, existing.as_ref());
        let res = register_entry(
            &mut tx, user, edition_id, batch_id, person_id.as_deref(), &input, &values.school, &values.grade,
            &values.category_id, &values.competition_ids,
        )
        .await?;
        match res {
            Registered::Fail(err) => {
                let skipped = err == "alreadyRegistered";
                let mut m = report_row(index, &name, if skipped { "SKIPPED" } else { "ERROR" }, Some(err));
                if skipped && let Some(p) = &person_id {
                    person_by_row.insert(index as i64, p.clone());
                    m.insert("personId".into(), json!(p));
                }
                out.push(m);
            }
            Registered::Ok { index_number, person_id, person_code, created } => {
                person_by_row.insert(index as i64, person_id.clone());
                let mut m = report_row(index, &name, if created { "CREATED" } else { "LINKED" }, None);
                m.insert("indexNumber".into(), json!(index_number));
                m.insert("personCode".into(), json!(person_code));
                m.insert("personId".into(), json!(person_id));
                out.push(m);
            }
        }
    }

    let count = |o: &[&str]| out.iter().filter(|r| o.contains(&r["outcome"].as_str().unwrap_or(""))).count() as i32;
    let counts = (count(&["CREATED", "LINKED"]), count(&["LINKED"]), count(&["SKIPPED", "ERROR"]));
    let rows_json: Vec<Value> = out.into_iter().map(Value::Object).collect();
    let mut next = report.as_object().cloned().unwrap_or_default();
    let mut all = prior;
    all.extend(rows_json.iter().cloned());
    next.insert("rows".into(), Value::Array(all));
    sqlx::query(
        r#"UPDATE "ImportBatch" SET "createdCount" = "createdCount" + $2, "linkedCount" = "linkedCount" + $3,
           "skippedCount" = "skippedCount" + $4, report = $5 WHERE id = $1"#,
    )
    .bind(batch_id)
    .bind(counts.0)
    .bind(counts.1)
    .bind(counts.2)
    .bind(Value::Object(next))
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Chunk::Done { rows: rows_json, persons: person_by_row.into_iter().collect() })
}

async fn commit_chunk_action(user: AuthUser, State(s): State<AppState>, jar: CookieJar, body: Bytes) -> Result<Response, ApiError> {
    let b = body_json(&body);
    let batch_id = b.get("batchId").and_then(Value::as_str).filter(|x| !x.is_empty()).map(str::to_string);
    let rows = parse_rows(b.get("rows"), true);
    // knownPersons: record<string,string>, default {}
    let known = match b.get("knownPersons") {
        None => Some(HashMap::new()),
        Some(Value::Object(o)) => o
            .iter()
            .map(|(k, v)| v.as_str().map(|s| (k.clone(), s.to_string())))
            .collect::<Option<HashMap<_, _>>>(),
        Some(_) => None,
    };
    let (Some(batch_id), Some(rows), Some(known)) = (batch_id, rows, known) else { return Ok(validation()) };
    user.require(Action::RegistrationWrite)?;
    let edition = {
        let mut conn = s.db.acquire().await?;
        current_edition(&mut conn, &jar).await?
    };
    let Some(edition) = edition else { return Ok(no_edition()) };
    let known: HashMap<i64, String> = known.into_iter().filter_map(|(k, v)| k.trim().parse::<f64>().ok().filter(|f| f.fract() == 0.0).map(|f| (f as i64, v))).collect();
    match commit_chunk(&s, &user, &edition.id, &batch_id, rows, known).await {
        Ok(Chunk::Done { rows, persons }) => {
            let persons: Map<String, Value> = persons.into_iter().map(|(k, v)| (k.to_string(), json!(v))).collect();
            Ok(Json(json!({ "ok": true, "rows": rows, "persons": persons })).into_response())
        }
        Ok(Chunk::BatchMissing) => Ok(key_err(StatusCode::CONFLICT, "batch")),
        Err(e) => Ok(failed(&e)),
    }
}

// ───────────────────────── finish-import-action ─────────────────────────

async fn finish_import_action(user: AuthUser, State(s): State<AppState>, jar: CookieJar, body: Bytes) -> Result<Response, ApiError> {
    let b = body_json(&body);
    let Some(batch_id) = b.get("batchId").and_then(Value::as_str).filter(|x| !x.is_empty()).map(str::to_string) else { return Ok(validation()) };
    user.require(Action::RegistrationWrite)?;
    let mut tx = s.db.begin().await?;
    let Some(edition) = current_edition(&mut tx, &jar).await? else { return Ok(no_edition()) };
    let row = sqlx::query(
        r#"SELECT report, "rowCount", "createdCount", "linkedCount", "skippedCount" FROM "ImportBatch" WHERE id=$1 AND "editionId"=$2 FOR UPDATE"#,
    )
    .bind(&batch_id)
    .bind(&edition.id)
    .fetch_optional(&mut *tx)
    .await?;
    let Some(row) = row else { return Ok(key_err(StatusCode::CONFLICT, "batch")) };
    let report: Value = row.get::<Option<Value>, _>("report").unwrap_or(Value::Null);
    if report.get("status").and_then(Value::as_str) != Some("DONE") {
        let mut next = report.as_object().cloned().unwrap_or_default();
        next.insert("status".into(), json!("DONE"));
        next.insert("finishedAt".into(), json!(chrono::Utc::now().format("%Y-%m-%dT%H:%M:%S%.3fZ").to_string()));
        sqlx::query(r#"UPDATE "ImportBatch" SET report=$2 WHERE id=$1"#).bind(&batch_id).bind(Value::Object(next)).execute(&mut *tx).await?;
        audit::write(
            &mut tx,
            AuditEntry {
                actor: actor(&user),
                action: "import.complete",
                entity_type: "ImportBatch",
                entity_id: &batch_id,
                edition_id: Some(&edition.id),
                before: None,
                after: Some(json!({
                    "rowCount": row.get::<i32, _>("rowCount"), "created": row.get::<i32, _>("createdCount"),
                    "linked": row.get::<i32, _>("linkedCount"), "skipped": row.get::<i32, _>("skippedCount"),
                })),
                reason: None,
                ip: None,
            },
        )
        .await?;
    }
    tx.commit().await?;
    Ok(Json(json!({ "ok": true })).into_response())
}

// ───────────────────────── GET/POST route handlers ─────────────────────────

/// Route handlers answer `{ok:false,error}` for every permission failure, like the TS `catch`.
fn write_guard(user: &AuthUser) -> Result<(), ApiError> {
    user.require(Action::RegistrationWrite)
}

async fn import_parse(user: AuthUser, State(s): State<AppState>, jar: CookieJar, mut mp: Multipart) -> Result<Response, ApiError> {
    write_guard(&user)?;
    let mut conn = s.db.acquire().await?;
    let Some(edition) = current_edition(&mut conn, &jar).await? else { return Ok(key_err(StatusCode::NOT_FOUND, "noEdition")) };

    let mut file: Option<(String, Bytes)> = None;
    loop {
        match mp.next_field().await {
            Ok(Some(field)) => {
                if field.name() == Some("file") && field.file_name().is_some() {
                    let name = field.file_name().unwrap_or_default().to_string();
                    match field.bytes().await {
                        Ok(b) => file = Some((name, b)),
                        Err(e) if e.status() == StatusCode::PAYLOAD_TOO_LARGE => return Ok(key_err(StatusCode::PAYLOAD_TOO_LARGE, "size")),
                        Err(_) => return Ok(key_err(StatusCode::BAD_REQUEST, "noFile")),
                    }
                    break;
                }
            }
            Ok(None) => break,
            Err(e) if e.status() == StatusCode::PAYLOAD_TOO_LARGE => return Ok(key_err(StatusCode::PAYLOAD_TOO_LARGE, "size")),
            Err(_) => return Ok(key_err(StatusCode::BAD_REQUEST, "noFile")),
        }
    }
    let Some((name, data)) = file else { return Ok(key_err(StatusCode::BAD_REQUEST, "noFile")) };
    let lower = name.to_lowercase();
    if !(lower.ends_with(".xlsx") || lower.ends_with(".csv")) {
        return Ok(key_err(StatusCode::BAD_REQUEST, "type"));
    }
    if data.len() > files::MAX_BYTES {
        return Ok(key_err(StatusCode::PAYLOAD_TOO_LARGE, "size"));
    }

    let n2 = name.clone();
    let parsed = tokio::task::spawn_blocking(move || files::parse_import_file(&n2, &data)).await.ok().and_then(Result::ok);
    let Some(parsed) = parsed else { return Ok(key_err(StatusCode::UNPROCESSABLE_ENTITY, "unreadable")) };
    if parsed.headers.is_empty() || parsed.rows.is_empty() {
        return Ok(key_err(StatusCode::BAD_REQUEST, "empty"));
    }
    if parsed.rows.len() > files::MAX_ROWS {
        return Ok(key_err(StatusCode::PAYLOAD_TOO_LARGE, "tooManyRows"));
    }
    let existing = match find_batch_by_hash(&mut conn, &edition.id, &parsed.file_hash).await? {
        Some((id, status)) => json!({ "batchId": id, "status": status_word(&status) }),
        None => Value::Null,
    };
    let rows: Vec<Value> = parsed.rows.iter().map(|(line, cells)| json!({ "line": line, "cells": cells })).collect();
    Ok(Json(json!({
        "ok": true,
        "fileName": name,
        "fileHash": parsed.file_hash,
        "headers": parsed.headers,
        "rows": rows,
        "mapping": guess_mapping(&parsed.headers),
        "existing": existing,
    }))
    .into_response())
}

fn xlsx_response(bytes: Vec<u8>, filename: &str) -> Response {
    (
        StatusCode::OK,
        [
            (header::CONTENT_TYPE, SPREADSHEET.to_string()),
            (header::CONTENT_DISPOSITION, format!("attachment; filename=\"{filename}\"")),
            (header::CACHE_CONTROL, "no-store".to_string()),
        ],
        bytes,
    )
        .into_response()
}

async fn import_template(user: AuthUser, State(s): State<AppState>, jar: CookieJar) -> Result<Response, ApiError> {
    write_guard(&user)?;
    let mut conn = s.db.acquire().await?;
    let mut reference = Vec::new();
    if let Some(edition) = current_edition(&mut conn, &jar).await? {
        let join = |a: &str, b: Option<String>| [Some(a.to_string()), b].into_iter().flatten().filter(|x| !x.is_empty()).collect::<Vec<_>>().join(" / ");
        let rows = sqlx::query(
            r#"SELECT a.code AS ccode, a.name AS cname, a."nameTa" AS cta, p.code AS pcode, p.name AS pname, p."nameTa" AS pta
               FROM "Competition" p JOIN "AgeCategory" a ON a.id = p."ageCategoryId"
               WHERE a."editionId" = $1 ORDER BY a."sortOrder", a.id, p."sortOrder", p.id"#,
        )
        .bind(&edition.id)
        .fetch_all(&mut *conn)
        .await?;
        for r in rows {
            reference.push(files::RefRow {
                category_code: r.get("ccode"),
                category: join(&r.get::<String, _>("cname"), r.get("cta")),
                competition_code: r.get("pcode"),
                competition: join(&r.get::<String, _>("pname"), r.get("pta")),
            });
        }
    }
    match files::template_xlsx(&reference) {
        Ok(b) => Ok(xlsx_response(b, "import-template.xlsx")),
        Err(e) => {
            tracing::error!(error = %e, "template build failed");
            Ok(key_err(StatusCode::INTERNAL_SERVER_ERROR, "internal"))
        }
    }
}

async fn import_report(user: AuthUser, State(s): State<AppState>, jar: CookieJar, Path(batch_id): Path<String>) -> Result<Response, ApiError> {
    write_guard(&user)?;
    let mut conn = s.db.acquire().await?;
    let Some(edition) = current_edition(&mut conn, &jar).await? else { return Err(ApiError::NotFound) };
    let row = sqlx::query(
        r#"SELECT "fileName", "rowCount", report, to_char("createdAt", 'YYYY-MM-DD HH24:MI') AS at FROM "ImportBatch" WHERE id=$1 AND "editionId"=$2"#,
    )
    .bind(&batch_id)
    .bind(&edition.id)
    .fetch_optional(&mut *conn)
    .await?
    .ok_or(ApiError::NotFound)?;
    let file_name: String = row.get("fileName");
    let report: Value = row.get::<Option<Value>, _>("report").unwrap_or(Value::Null);
    let rows = report.get("rows").and_then(Value::as_array).cloned().unwrap_or_default();
    let locale = match jar.get("cm_locale").map(|c| c.value().to_string()) {
        Some(l) if l == "en" || l == "ta" => l,
        _ => user.locale.clone(),
    };
    let at: String = row.get("at");
    let built = files::report_xlsx(&files::ReportInput { locale: &locale, file_name: &file_name, created_at: &at, row_count: row.get("rowCount"), rows: &rows });
    match built {
        Ok(b) => Ok(xlsx_response(b, &format!("{}-report.xlsx", files::safe_file_stem(&file_name)))),
        Err(e) => {
            tracing::error!(error = %e, "report build failed");
            Ok(key_err(StatusCode::INTERNAL_SERVER_ERROR, "internal"))
        }
    }
}
