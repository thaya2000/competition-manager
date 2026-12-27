//! Age categories, competitions and marking schemes (ports of src/server/actions/{categories,competitions,schemes}.ts
//! and src/server/queries/schemes.ts).
use std::collections::{HashMap, HashSet};

use axum::{
    Json, Router,
    extract::{Path, Query, State},
    http::StatusCode,
    response::{IntoResponse, Response},
    routing::{get, post},
};
use axum_extra::extract::cookie::CookieJar;
use serde_json::{Value, json};
use sqlx::PgConnection;

use super::{AppState, guard::csrf_guarded};
use crate::{
    domain::codes::make_code,
    audit::{self, Actor, AuditEntry},
    auth::{permissions::Action, session::AuthUser},
    domain::schemes::{SchemeUsage, parse_scheme_input},
    error::ApiError,
    http::{new_id, ok, ok_id},
};

pub fn routes() -> Router<AppState> {
    csrf_guarded(
        Router::new()
            .route("/api/categories/{editionId}/create-category", post(create_category))
            .route("/api/categories/{id}/update-category", post(update_category))
            .route("/api/categories/{id}/delete-category", post(delete_category))
            .route("/api/categories/{editionId}/reorder-categories", post(reorder_categories))
            .route("/api/competitions/{categoryId}/create-competition", post(create_competition))
            .route("/api/competitions/{id}/update-competition", post(update_competition))
            .route("/api/competitions/{id}/delete-competition", post(delete_competition))
            .route("/api/competitions/{categoryId}/reorder-competitions", post(reorder_competitions))
            .route("/api/schemes/save-scheme", post(save_scheme))
            .route("/api/schemes/{schemeId}/duplicate-scheme", post(duplicate_scheme))
            .route("/api/schemes/{schemeId}/delete-scheme", post(delete_scheme))
            .route("/api/schemes/list-schemes", get(list_schemes))
            .route("/api/schemes/get-scheme", get(get_scheme)),
    )
}

// ───────────── validation (zod schemas of src/components/setup/schemas.ts) ─────────────

type Fields = HashMap<String, String>;

fn js_trim(s: &str) -> &str {
    s.trim_matches(|c: char| c != '\u{85}' && (c.is_whitespace() || c == '\u{FEFF}'))
}

fn u16len(s: &str) -> usize {
    s.encode_utf16().count()
}

fn bad(f: &mut Fields, k: &str, m: &str) {
    f.entry(k.to_string()).or_insert_with(|| m.to_string());
}

/// z.string().trim().min(1).max(max)
fn req_text(v: &Value, key: &str, max: usize, f: &mut Fields) -> String {
    match v.get(key) {
        Some(Value::String(s)) => {
            let t = js_trim(s);
            if t.is_empty() || u16len(t) > max {
                bad(f, key, "invalid");
            }
            t.to_string()
        }
        _ => {
            bad(f, key, "invalid");
            String::new()
        }
    }
}

/// optText: string -> trim || null; null/missing -> null; max length; other types invalid.
fn opt_text(v: &Value, key: &str, max: usize, f: &mut Fields) -> Option<String> {
    match v.get(key) {
        None | Some(Value::Null) => None,
        Some(Value::String(s)) => {
            let t = js_trim(s);
            if t.is_empty() {
                None
            } else {
                if u16len(t) > max {
                    bad(f, key, "invalid");
                }
                Some(t.to_string())
            }
        }
        _ => {
            bad(f, key, "invalid");
            None
        }
    }
}

/// code: optional (empty means "make one"), trim, up to 12 of [A-Za-z0-9_-], upper-cased. Bad characters -> "code".
fn code_field(v: &Value, f: &mut Fields) -> String {
    match v.get("code") {
        Some(Value::String(s)) => {
            let t = js_trim(s);
            if u16len(t) > 12 {
                bad(f, "code", "invalid");
            } else if !t.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-') {
                bad(f, "code", "code");
            }
            t.to_uppercase()
        }
        None | Some(Value::Null) => String::new(),
        _ => {
            bad(f, "code", "invalid");
            String::new()
        }
    }
}

/// z.coerce.number().int().min(lo).max(hi)
fn coerce_int(v: &Value, key: &str, lo: i64, hi: i64, f: &mut Fields) -> i64 {
    let n = match v.get(key) {
        Some(Value::Number(n)) => n.as_f64(),
        Some(Value::String(s)) => {
            let t = js_trim(s);
            if t.is_empty() { Some(0.0) } else { t.parse::<f64>().ok() }
        }
        Some(Value::Bool(b)) => Some(if *b { 1.0 } else { 0.0 }),
        Some(Value::Null) => Some(0.0),
        _ => None,
    };
    match n {
        Some(n) if n.is_finite() && n.fract() == 0.0 && n >= lo as f64 && n <= hi as f64 => n as i64,
        _ => {
            bad(f, key, "invalid");
            lo
        }
    }
}

#[derive(Debug)]
struct CategoryIn {
    code: String,
    name: String,
    name_ta: Option<String>,
    description: Option<String>,
}

fn parse_category(v: &Value) -> Result<CategoryIn, Fields> {
    let mut f = Fields::new();
    let code = code_field(v, &mut f);
    let name = req_text(v, "name", 120, &mut f);
    let name_ta = opt_text(v, "nameTa", 120, &mut f);
    let description = opt_text(v, "description", 300, &mut f);
    if f.is_empty() { Ok(CategoryIn { code, name, name_ta, description }) } else { Err(f) }
}

#[derive(Debug)]
struct CompetitionIn {
    code: String,
    name: String,
    name_ta: Option<String>,
    description: Option<String>,
    /// None until the organiser picks one.
    scheme_id: Option<String>,
    /// None leaves it as it is (3 for a new event); it is set when the results are finalized.
    winner_places: Option<i32>,
    /// None leaves the time as it is; Some(None) removes it.
    time: Option<(Option<i32>, bool)>,
    room_ids: Option<Vec<String>>,
    /// None leaves it; it belongs to the event, so every age group takes it.
    sit_together: Option<bool>,
}

fn parse_competition(v: &Value) -> Result<CompetitionIn, Fields> {
    let mut f = Fields::new();
    let code = code_field(v, &mut f);
    let name = req_text(v, "name", 120, &mut f);
    let name_ta = opt_text(v, "nameTa", 120, &mut f);
    let description = opt_text(v, "description", 300, &mut f);
    let scheme_id = match v.get("markingSchemeId") {
        Some(Value::String(s)) if !s.is_empty() => Some(s.clone()),
        None | Some(Value::Null) | Some(Value::String(_)) => None,
        _ => {
            bad(&mut f, "markingSchemeId", "invalid");
            None
        }
    };
    let winner_places = match v.get("winnerPlaces") {
        None | Some(Value::Null) => None,
        Some(_) => Some(coerce_int(v, "winnerPlaces", 1, 10, &mut f) as i32),
    };
    let time = v.get("timeMinutes").map(|m| {
        let minutes = (!m.is_null()).then(|| coerce_int(v, "timeMinutes", 1, 480, &mut f) as i32);
        (minutes, v["timePerChild"].as_bool().unwrap_or(false))
    });
    // absent = leave as it is
    let room_ids = v.get("roomIds").and_then(Value::as_array).map(|a| a.iter().filter_map(|x| x.as_str().map(str::to_string)).collect::<Vec<_>>());
    let sit_together = v.get("sitTogether").and_then(Value::as_bool);
    if f.is_empty() {
        Ok(CompetitionIn { code, name, name_ta, description, scheme_id, winner_places, time, room_ids, sit_together })
    } else {
        Err(f)
    }
}

/// z.array(z.string()).max(200)
fn parse_ordered_ids(v: &Value) -> Result<Vec<String>, ApiError> {
    let arr = v.get("orderedIds").and_then(Value::as_array).ok_or_else(|| ApiError::Invalid(Fields::new()))?;
    if arr.len() > 200 {
        return Err(ApiError::Invalid(Fields::new()));
    }
    arr.iter()
        .map(|x| x.as_str().map(str::to_string).ok_or_else(|| ApiError::Invalid(Fields::new())))
        .collect()
}

/// Same ids, each exactly once.
fn same_id_set(ids: &[String], existing: &[String]) -> bool {
    let set: HashSet<&String> = existing.iter().collect();
    let given: HashSet<&String> = ids.iter().collect();
    ids.len() == set.len() && given == set
}

fn actor(u: &AuthUser) -> Actor {
    Actor { kind: "user", id: Some(u.id.clone()), name: Some(u.name.clone()) }
}

fn code_taken() -> ApiError {
    ApiError::Invalid(HashMap::from([("code".to_string(), "codeTaken".to_string())]))
}

fn key_err(status: StatusCode, key: &str) -> Response {
    (status, Json(json!({ "ok": false, "error": key }))).into_response()
}

// ───────────── categories ─────────────

macro_rules! has_marks {
    () => {
        r#"(EXISTS (SELECT 1 FROM "MarkSheet" ms WHERE ms."roundId"=r.id)
    OR EXISTS (SELECT 1 FROM "RoundSeat" rs JOIN "Mark" m ON m."seatId"=rs.id WHERE rs."roundId"=r.id))"#
    };
}

async fn create_category(user: AuthUser, State(s): State<AppState>, Path(edition_id): Path<String>, Json(body): Json<Value>) -> Result<Json<Value>, ApiError> {
    user.require(Action::SetupManage)?;
    let mut p = parse_category(&body).map_err(ApiError::Invalid)?;
    let mut tx = s.db.begin().await?;
    if sqlx::query_scalar::<_, String>(r#"SELECT id FROM "Edition" WHERE id=$1"#).bind(&edition_id).fetch_optional(&mut *tx).await?.is_none() {
        return Err(ApiError::NotFound);
    }
    if p.code.is_empty() {
        let taken: Vec<String> = sqlx::query_scalar(r#"SELECT code FROM "AgeCategory" WHERE "editionId"=$1"#).bind(&edition_id).fetch_all(&mut *tx).await?;
        p.code = make_code(&p.name, &taken);
    }
    if sqlx::query_scalar::<_, String>(r#"SELECT id FROM "AgeCategory" WHERE "editionId"=$1 AND code=$2"#).bind(&edition_id).bind(&p.code).fetch_optional(&mut *tx).await?.is_some() {
        return Err(code_taken());
    }
    let max: Option<i32> = sqlx::query_scalar(r#"SELECT MAX("sortOrder") FROM "AgeCategory" WHERE "editionId"=$1"#).bind(&edition_id).fetch_one(&mut *tx).await?;
    let id = new_id();
    let after: Value = sqlx::query_scalar(
        r#"WITH c AS (INSERT INTO "AgeCategory" (id,"editionId",code,name,"nameTa",description,"sortOrder") VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *) SELECT to_jsonb(c) FROM c"#,
    )
    .bind(&id).bind(&edition_id).bind(&p.code).bind(&p.name).bind(&p.name_ta).bind(&p.description).bind(max.unwrap_or(-1) + 1)
    .fetch_one(&mut *tx).await?;
    audit::write(&mut tx, AuditEntry { actor: actor(&user), action: "category.create", entity_type: "AgeCategory", entity_id: &id, edition_id: Some(&edition_id), before: None, after: Some(after), reason: None, ip: None }).await?;
    tx.commit().await?;
    Ok(ok_id(&id))
}

async fn update_category(user: AuthUser, State(s): State<AppState>, Path(id): Path<String>, Json(body): Json<Value>) -> Result<Json<Value>, ApiError> {
    user.require(Action::SetupManage)?;
    let mut p = parse_category(&body).map_err(ApiError::Invalid)?;
    let mut tx = s.db.begin().await?;
    let before: Option<Value> = sqlx::query_scalar(r#"SELECT to_jsonb(c) FROM "AgeCategory" c WHERE id=$1 FOR UPDATE"#).bind(&id).fetch_optional(&mut *tx).await?;
    let before = before.ok_or(ApiError::NotFound)?;
    if p.code.is_empty() {
        p.code = before["code"].as_str().unwrap_or_default().to_string();
    }
    let edition_id = before["editionId"].as_str().unwrap_or_default().to_string();
    if sqlx::query_scalar::<_, String>(r#"SELECT id FROM "AgeCategory" WHERE "editionId"=$1 AND code=$2 AND id<>$3"#).bind(&edition_id).bind(&p.code).bind(&id).fetch_optional(&mut *tx).await?.is_some() {
        return Err(code_taken());
    }
    // The code is part of the entry numbers already handed out.
    if before["code"].as_str() != Some(p.code.as_str()) {
        let used: bool = sqlx::query_scalar(r#"SELECT EXISTS (SELECT 1 FROM "Entry" WHERE "ageCategoryId"=$1)"#).bind(&id).fetch_one(&mut *tx).await?;
        if used {
            return Err(ApiError::Conflict("codeLocked"));
        }
    }
    let after: Value = sqlx::query_scalar(
        r#"WITH c AS (UPDATE "AgeCategory" SET code=$2,name=$3,"nameTa"=$4,description=$5 WHERE id=$1 RETURNING *) SELECT to_jsonb(c) FROM c"#,
    )
    .bind(&id).bind(&p.code).bind(&p.name).bind(&p.name_ta).bind(&p.description)
    .fetch_one(&mut *tx).await?;
    audit::write(&mut tx, AuditEntry { actor: actor(&user), action: "category.update", entity_type: "AgeCategory", entity_id: &id, edition_id: Some(&edition_id), before: Some(before), after: Some(after), reason: None, ip: None }).await?;
    tx.commit().await?;
    Ok(ok())
}

async fn delete_category(user: AuthUser, State(s): State<AppState>, Path(id): Path<String>) -> Result<Json<Value>, ApiError> {
    user.require(Action::SetupManage)?;
    let mut tx = s.db.begin().await?;
    let row: Option<(String, String, String, i64)> = sqlx::query_as(
        r#"SELECT "editionId", code, name, (SELECT COUNT(*) FROM "Entry" e WHERE e."ageCategoryId"=c.id) FROM "AgeCategory" c WHERE id=$1 FOR UPDATE"#,
    )
    .bind(&id).fetch_optional(&mut *tx).await?;
    let (edition_id, code, name, entries) = row.ok_or(ApiError::NotFound)?;
    if entries > 0 {
        return Err(ApiError::Conflict("hasEntries"));
    }
    let parts: i64 = sqlx::query_scalar(r#"SELECT COUNT(*) FROM "Participation" p JOIN "Competition" c ON c.id=p."competitionId" WHERE c."ageCategoryId"=$1"#).bind(&id).fetch_one(&mut *tx).await?;
    if parts > 0 {
        return Err(ApiError::Conflict("hasEntries"));
    }
    sqlx::query(r#"DELETE FROM "AgeCategory" WHERE id=$1"#).bind(&id).execute(&mut *tx).await?;
    audit::write(&mut tx, AuditEntry { actor: actor(&user), action: "category.delete", entity_type: "AgeCategory", entity_id: &id, edition_id: Some(&edition_id), before: Some(json!({ "code": code, "name": name })), after: None, reason: None, ip: None }).await?;
    tx.commit().await?;
    Ok(ok())
}

async fn reorder_categories(user: AuthUser, State(s): State<AppState>, Path(edition_id): Path<String>, Json(body): Json<Value>) -> Result<Json<Value>, ApiError> {
    user.require(Action::SetupManage)?;
    let ids = parse_ordered_ids(&body)?;
    let mut tx = s.db.begin().await?;
    let existing: Vec<String> = sqlx::query_scalar(r#"SELECT id FROM "AgeCategory" WHERE "editionId"=$1"#).bind(&edition_id).fetch_all(&mut *tx).await?;
    if !same_id_set(&ids, &existing) {
        return Err(ApiError::Invalid(Fields::new()));
    }
    for (i, id) in ids.iter().enumerate() {
        sqlx::query(r#"UPDATE "AgeCategory" SET "sortOrder"=$2 WHERE id=$1"#).bind(id).bind(i as i32).execute(&mut *tx).await?;
    }
    audit::write(&mut tx, AuditEntry { actor: actor(&user), action: "category.reorder", entity_type: "Edition", entity_id: &edition_id, edition_id: Some(&edition_id), before: None, after: Some(json!({ "order": ids })), reason: None, ip: None }).await?;
    tx.commit().await?;
    Ok(ok())
}

// ───────────── competitions ─────────────

async fn create_competition(user: AuthUser, State(s): State<AppState>, Path(category_id): Path<String>, Json(body): Json<Value>) -> Result<Response, ApiError> {
    user.require(Action::SetupManage)?;
    let mut p = parse_competition(&body).map_err(ApiError::Invalid)?;
    let mut tx = s.db.begin().await?;
    let edition_id: Option<String> = sqlx::query_scalar(r#"SELECT "editionId" FROM "AgeCategory" WHERE id=$1"#).bind(&category_id).fetch_optional(&mut *tx).await?;
    let edition_id = edition_id.ok_or(ApiError::NotFound)?;
    if p.scheme_id.is_some() && sqlx::query_scalar::<_, String>(r#"SELECT id FROM "MarkingScheme" WHERE id=$1 AND "editionId"=$2"#).bind(&p.scheme_id).bind(&edition_id).fetch_optional(&mut *tx).await?.is_none() {
        return Ok(key_err(StatusCode::NOT_FOUND, "invalidScheme"));
    }
    if p.code.is_empty() {
        let taken: Vec<String> = sqlx::query_scalar(r#"SELECT code FROM "Competition" WHERE "ageCategoryId"=$1"#).bind(&category_id).fetch_all(&mut *tx).await?;
        p.code = make_code(&p.name, &taken);
    }
    if sqlx::query_scalar::<_, String>(r#"SELECT id FROM "Competition" WHERE "ageCategoryId"=$1 AND code=$2"#).bind(&category_id).bind(&p.code).fetch_optional(&mut *tx).await?.is_some() {
        return Err(code_taken());
    }
    let max: Option<i32> = sqlx::query_scalar(r#"SELECT MAX("sortOrder") FROM "Competition" WHERE "ageCategoryId"=$1"#).bind(&category_id).fetch_one(&mut *tx).await?;
    let id = new_id();
    let after: Value = sqlx::query_scalar(
        r#"WITH c AS (INSERT INTO "Competition" (id,"ageCategoryId",code,name,"nameTa",description,"markingSchemeId","winnerPlaces","sortOrder","timeMinutes","timePerChild","roomIds","sitTogether")
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,COALESCE($10,120),$11,ARRAY(SELECT id FROM "Room" WHERE "editionId"=$12 AND id = ANY($13)),
             EXISTS (SELECT 1 FROM "Competition" c JOIN "AgeCategory" a ON a.id=c."ageCategoryId" WHERE a."editionId"=$12 AND c.code=$3 AND c."sitTogether")) RETURNING *) SELECT to_jsonb(c) FROM c"#,
    )
    .bind(&id).bind(&category_id).bind(&p.code).bind(&p.name).bind(&p.name_ta).bind(&p.description).bind(&p.scheme_id)
    .bind(p.winner_places.unwrap_or(3)).bind(max.unwrap_or(-1) + 1)
    .bind(p.time.and_then(|t| t.0)).bind(p.time.is_some_and(|t| t.1))
    .bind(&edition_id).bind(p.room_ids.unwrap_or_default())
    .fetch_one(&mut *tx).await?;
    share_sitting(&mut tx, &edition_id, &p.code, p.sit_together).await?;
    audit::write(&mut tx, AuditEntry { actor: actor(&user), action: "competition.create", entity_type: "Competition", entity_id: &id, edition_id: Some(&edition_id), before: None, after: Some(after), reason: None, ip: None }).await?;
    tx.commit().await?;
    Ok(ok_id(&id).into_response())
}

/// Sitting together is a property of the event: every age group with this code takes it.
async fn share_sitting(c: &mut sqlx::PgConnection, edition: &str, code: &str, on: Option<bool>) -> Result<(), sqlx::Error> {
    if let Some(on) = on {
        sqlx::query(r#"UPDATE "Competition" k SET "sitTogether"=$3 FROM "AgeCategory" a WHERE a.id=k."ageCategoryId" AND a."editionId"=$1 AND k.code=$2"#)
            .bind(edition).bind(code).bind(on).execute(c).await?;
    }
    Ok(())
}

async fn update_competition(user: AuthUser, State(s): State<AppState>, Path(id): Path<String>, Json(body): Json<Value>) -> Result<Response, ApiError> {
    user.require(Action::SetupManage)?;
    let mut p = parse_competition(&body).map_err(ApiError::Invalid)?;
    let mut tx = s.db.begin().await?;
    let row: Option<(Value, String, String)> = sqlx::query_as(
        r#"SELECT to_jsonb(c), c."ageCategoryId", a."editionId" FROM "Competition" c JOIN "AgeCategory" a ON a.id=c."ageCategoryId" WHERE c.id=$1 FOR UPDATE OF c"#,
    )
    .bind(&id).fetch_optional(&mut *tx).await?;
    let (before, category_id, edition_id) = row.ok_or(ApiError::NotFound)?;
    if p.scheme_id.is_some() && sqlx::query_scalar::<_, String>(r#"SELECT id FROM "MarkingScheme" WHERE id=$1 AND "editionId"=$2"#).bind(&p.scheme_id).bind(&edition_id).fetch_optional(&mut *tx).await?.is_none() {
        return Ok(key_err(StatusCode::NOT_FOUND, "invalidScheme"));
    }
    if p.code.is_empty() {
        p.code = before["code"].as_str().unwrap_or_default().to_string();
    }
    // Marks belong to the scheme they were given on, and approved winners to the number of places.
    // Rounds are marked with the scheme, so it cannot be taken away once they exist.
    if p.scheme_id.is_none() && !before["markingSchemeId"].is_null() {
        let planned: bool = sqlx::query_scalar(r#"SELECT EXISTS (SELECT 1 FROM "Round" WHERE "competitionId"=$1)"#).bind(&id).fetch_one(&mut *tx).await?;
        if planned {
            return Err(ApiError::Conflict("schemeNeeded"));
        }
    }
    if before["markingSchemeId"].as_str() != p.scheme_id.as_deref() {
        let marked: bool = sqlx::query_scalar(concat!(r#"SELECT EXISTS (SELECT 1 FROM "Round" r WHERE r."competitionId"=$1 AND r."schemeOverrideId" IS NULL AND "#, has_marks!(), ")"))
            .bind(&id).fetch_one(&mut *tx).await?;
        if marked {
            return Err(ApiError::Conflict("schemeLocked"));
        }
    }
    if p.winner_places.is_some_and(|n| before["winnerPlaces"].as_i64() != Some(i64::from(n))) {
        let awarded: bool = sqlx::query_scalar(r#"SELECT EXISTS (SELECT 1 FROM "Award" w JOIN "Participation" p ON p.id=w."participationId" WHERE p."competitionId"=$1)"#)
            .bind(&id).fetch_one(&mut *tx).await?;
        if awarded {
            return Err(ApiError::Conflict("placesLocked"));
        }
    }
    if sqlx::query_scalar::<_, String>(r#"SELECT id FROM "Competition" WHERE "ageCategoryId"=$1 AND code=$2 AND id<>$3"#).bind(&category_id).bind(&p.code).bind(&id).fetch_optional(&mut *tx).await?.is_some() {
        return Err(code_taken());
    }
    let after: Value = sqlx::query_scalar(
        r#"WITH c AS (UPDATE "Competition" SET code=$2,name=$3,"nameTa"=$4,description=$5,"markingSchemeId"=$6,"winnerPlaces"=COALESCE($7,"winnerPlaces"),"timeMinutes"=CASE WHEN $8 THEN COALESCE($9,120) ELSE "timeMinutes" END,"timePerChild"=CASE WHEN $8 THEN $10 ELSE "timePerChild" END,"roomIds"=CASE WHEN $11 THEN ARRAY(SELECT id FROM "Room" WHERE "editionId"=$12 AND id = ANY($13)) ELSE "roomIds" END WHERE id=$1 RETURNING *) SELECT to_jsonb(c) FROM c"#,
    )
    .bind(&id).bind(&p.code).bind(&p.name).bind(&p.name_ta).bind(&p.description).bind(&p.scheme_id).bind(p.winner_places)
    .bind(p.time.is_some()).bind(p.time.and_then(|t| t.0)).bind(p.time.is_some_and(|t| t.1))
    .bind(p.room_ids.is_some()).bind(&edition_id).bind(p.room_ids.clone().unwrap_or_default())
    .fetch_one(&mut *tx).await?;
    share_sitting(&mut tx, &edition_id, &p.code, p.sit_together).await?;
    // rounds already planned take the new length
    if p.time.is_some() {
        super::timetable::apply_times(&mut tx, &edition_id).await?;
    }
    audit::write(&mut tx, AuditEntry { actor: actor(&user), action: "competition.update", entity_type: "Competition", entity_id: &id, edition_id: Some(&edition_id), before: Some(before), after: Some(after), reason: None, ip: None }).await?;
    tx.commit().await?;
    Ok(ok().into_response())
}

async fn delete_competition(user: AuthUser, State(s): State<AppState>, Path(id): Path<String>) -> Result<Json<Value>, ApiError> {
    user.require(Action::SetupManage)?;
    let mut tx = s.db.begin().await?;
    let row: Option<(String, String, String)> = sqlx::query_as(
        r#"SELECT a."editionId", c.code, c.name FROM "Competition" c JOIN "AgeCategory" a ON a.id=c."ageCategoryId" WHERE c.id=$1 FOR UPDATE OF c"#,
    )
    .bind(&id).fetch_optional(&mut *tx).await?;
    let (edition_id, code, name) = row.ok_or(ApiError::NotFound)?;
    let parts: i64 = sqlx::query_scalar(r#"SELECT COUNT(*) FROM "Participation" WHERE "competitionId"=$1"#).bind(&id).fetch_one(&mut *tx).await?;
    if parts > 0 {
        return Err(ApiError::Conflict("hasEntries"));
    }
    sqlx::query(r#"DELETE FROM "Competition" WHERE id=$1"#).bind(&id).execute(&mut *tx).await?;
    audit::write(&mut tx, AuditEntry { actor: actor(&user), action: "competition.delete", entity_type: "Competition", entity_id: &id, edition_id: Some(&edition_id), before: Some(json!({ "code": code, "name": name })), after: None, reason: None, ip: None }).await?;
    tx.commit().await?;
    Ok(ok())
}

async fn reorder_competitions(user: AuthUser, State(s): State<AppState>, Path(category_id): Path<String>, Json(body): Json<Value>) -> Result<Json<Value>, ApiError> {
    user.require(Action::SetupManage)?;
    let ids = parse_ordered_ids(&body)?;
    let mut tx = s.db.begin().await?;
    let edition_id: Option<String> = sqlx::query_scalar(r#"SELECT "editionId" FROM "AgeCategory" WHERE id=$1"#).bind(&category_id).fetch_optional(&mut *tx).await?;
    let edition_id = edition_id.ok_or(ApiError::NotFound)?;
    let existing: Vec<String> = sqlx::query_scalar(r#"SELECT id FROM "Competition" WHERE "ageCategoryId"=$1"#).bind(&category_id).fetch_all(&mut *tx).await?;
    if !same_id_set(&ids, &existing) {
        return Err(ApiError::Invalid(Fields::new()));
    }
    for (i, id) in ids.iter().enumerate() {
        sqlx::query(r#"UPDATE "Competition" SET "sortOrder"=$2 WHERE id=$1"#).bind(id).bind(i as i32).execute(&mut *tx).await?;
    }
    audit::write(&mut tx, AuditEntry { actor: actor(&user), action: "competition.reorder", entity_type: "AgeCategory", entity_id: &category_id, edition_id: Some(&edition_id), before: None, after: Some(json!({ "order": ids })), reason: None, ip: None }).await?;
    tx.commit().await?;
    Ok(ok())
}

// ───────────── marking schemes ─────────────

struct Usage {
    usage: SchemeUsage,
    free_competition_ids: Vec<String>,
    free_round_ids: Vec<String>,
}

/// Which competitions/rounds use a scheme and which of them already have marks or sheets (queries/schemes.ts `schemeUsage`).
async fn scheme_usage(c: &mut PgConnection, scheme_id: &str) -> Result<Usage, sqlx::Error> {
    let comps: Vec<(String, bool)> = sqlx::query_as(concat!(
        r#"SELECT c.id, EXISTS (SELECT 1 FROM "Round" r WHERE r."competitionId"=c.id AND r."schemeOverrideId" IS NULL AND "#, has_marks!(),
        r#") FROM "Competition" c WHERE c."markingSchemeId"=$1 ORDER BY c.id"#
    ))
    .bind(scheme_id).fetch_all(&mut *c).await?;
    let rounds: Vec<(String, bool)> = sqlx::query_as(concat!(
        r#"SELECT r.id, "#, has_marks!(), r#" FROM "Round" r WHERE r."schemeOverrideId"=$1 ORDER BY r.id"#
    ))
    .bind(scheme_id).fetch_all(&mut *c).await?;
    Ok(Usage {
        usage: SchemeUsage {
            competitions: comps.len() as u32,
            locked_competitions: comps.iter().filter(|x| x.1).count() as u32,
            locked_rounds: rounds.iter().filter(|x| x.1).count() as u32,
        },
        free_competition_ids: comps.iter().filter(|x| !x.1).map(|x| x.0.clone()).collect(),
        free_round_ids: rounds.iter().filter(|x| !x.1).map(|x| x.0.clone()).collect(),
    })
}

type CritRow = (String, Option<String>, f64, f64);

/// snapshot() of the TS: { name, nameTa, criteria: [{ name, max, step }] }
fn snapshot(name: &str, name_ta: &Option<String>, criteria: &[CritRow]) -> Value {
    json!({
        "name": name,
        "nameTa": name_ta,
        "criteria": criteria.iter().map(|c| json!({ "name": c.0, "max": c.2, "step": c.3 })).collect::<Vec<_>>(),
    })
}

async fn criteria_of(c: &mut PgConnection, scheme_id: &str) -> Result<Vec<CritRow>, sqlx::Error> {
    sqlx::query_as(r#"SELECT name, "nameTa", "maxMarks"::float8, step::float8 FROM "Criterion" WHERE "schemeId"=$1 ORDER BY "sortOrder", id"#)
        .bind(scheme_id).fetch_all(c).await
}

/// A name not yet used in the edition: base + suffix(2), suffix(3), ...
async fn free_name(c: &mut PgConnection, edition_id: &str, base: &str, suffix: impl Fn(u32) -> String) -> Result<String, sqlx::Error> {
    let taken: HashSet<String> = sqlx::query_scalar(r#"SELECT name FROM "MarkingScheme" WHERE "editionId"=$1"#).bind(edition_id).fetch_all(c).await?.into_iter().collect();
    let mut n = 2;
    loop {
        let cand = format!("{base}{}", suffix(n));
        if !taken.contains(&cand) {
            return Ok(cand);
        }
        n += 1;
    }
}

fn version_suffix(locale: &str, n: u32) -> String {
    if locale == "ta" { format!(" (பதிப்பு {n})") } else { format!(" (v{n})") }
}

fn copy_suffix(locale: &str, n: u32) -> String {
    match (locale == "ta", n) {
        (true, 2) => " (நகல்)".to_string(),
        (true, n) => format!(" (நகல் {n})"),
        (false, 2) => " (copy)".to_string(),
        (false, n) => format!(" (copy {n})"),
    }
}

fn none_if_empty(s: &str) -> Option<&str> {
    if s.is_empty() { None } else { Some(s) }
}

async fn insert_criterion(c: &mut PgConnection, id: &str, scheme_id: &str, cr: &crate::domain::schemes::Criterion, i: usize) -> Result<(), sqlx::Error> {
    sqlx::query(
        r#"INSERT INTO "Criterion" (id,"schemeId",name,"nameTa",description,"maxMarks",step,"sortOrder") VALUES ($1,$2,$3,$4,$5,($6::float8)::numeric,($7::float8)::numeric,$8)"#,
    )
    .bind(id).bind(scheme_id).bind(&cr.name).bind(none_if_empty(&cr.name_ta)).bind(none_if_empty(&cr.description)).bind(cr.max_marks).bind(cr.step).bind(i as i32)
    .execute(c).await?;
    Ok(())
}

/// Current edition: `cm_edition` cookie, else newest non-archived, else newest (src/lib/edition.ts).
async fn current_edition(c: &mut PgConnection, jar: &CookieJar) -> Result<Option<String>, sqlx::Error> {
    if let Some(ck) = jar.get("cm_edition") {
        if let Some(id) = sqlx::query_scalar::<_, String>(r#"SELECT id FROM "Edition" WHERE id=$1"#).bind(ck.value()).fetch_optional(&mut *c).await? {
            return Ok(Some(id));
        }
    }
    let ids: Vec<(String, String)> = sqlx::query_as(r#"SELECT id, status::text FROM "Edition" ORDER BY year DESC"#).fetch_all(c).await?;
    Ok(ids.iter().find(|e| e.1 != "ARCHIVED").or(ids.first()).map(|e| e.0.clone()))
}

async fn save_scheme(user: AuthUser, State(s): State<AppState>, jar: CookieJar, Json(body): Json<Value>) -> Result<Response, ApiError> {
    // Same order as the TS: validate first, then check the permission.
    let input = parse_scheme_input(&body).map_err(ApiError::Invalid)?;
    user.require(Action::SetupManage)?;
    let mut tx = s.db.begin().await?;
    let name_ta = none_if_empty(&input.name_ta).map(str::to_string);

    let Some(id) = input.id.clone() else {
        let Some(edition_id) = current_edition(&mut tx, &jar).await? else { return Ok(key_err(StatusCode::CONFLICT, "noEdition")) };
        let new = new_id();
        sqlx::query(r#"INSERT INTO "MarkingScheme" (id,"editionId",name,"nameTa") VALUES ($1,$2,$3,$4)"#).bind(&new).bind(&edition_id).bind(&input.name).bind(&name_ta).execute(&mut *tx).await?;
        for (i, cr) in input.criteria.iter().enumerate() {
            insert_criterion(&mut tx, &new_id(), &new, cr, i).await?;
        }
        let crit = criteria_of(&mut tx, &new).await?;
        audit::write(&mut tx, AuditEntry { actor: actor(&user), action: "scheme.create", entity_type: "MarkingScheme", entity_id: &new, edition_id: Some(&edition_id), before: None, after: Some(snapshot(&input.name, &name_ta, &crit)), reason: None, ip: None }).await?;
        tx.commit().await?;
        return Ok(Json(json!({ "ok": true, "id": new, "copied": false, "repointedCompetitions": 0, "repointedRounds": 0 })).into_response());
    };

    let existing: Option<(String, String, Option<String>)> = sqlx::query_as(r#"SELECT "editionId", name, "nameTa" FROM "MarkingScheme" WHERE id=$1 FOR UPDATE"#).bind(&id).fetch_optional(&mut *tx).await?;
    let (edition_id, ex_name, ex_name_ta) = existing.ok_or(ApiError::NotFound)?;
    let ex_crit = criteria_of(&mut tx, &id).await?;
    let u = scheme_usage(&mut tx, &id).await?;
    let locked = u.usage.locked_competitions > 0 || u.usage.locked_rounds > 0;

    if locked {
        if !input.confirm_copy {
            return Ok((
                StatusCode::CONFLICT,
                Json(json!({ "ok": false, "error": "needsCopy", "usage": u.usage,
                    "repoint": { "competitions": u.free_competition_ids.len(), "rounds": u.free_round_ids.len() } })),
            ).into_response());
        }
        // Copy-on-write: the marked rounds keep the old scheme untouched.
        let new_name = if input.name == ex_name {
            free_name(&mut tx, &edition_id, &input.name, |n| version_suffix(&user.locale, n)).await?
        } else {
            input.name.clone()
        };
        let copy = new_id();
        sqlx::query(r#"INSERT INTO "MarkingScheme" (id,"editionId",name,"nameTa") VALUES ($1,$2,$3,$4)"#).bind(&copy).bind(&edition_id).bind(&new_name).bind(&name_ta).execute(&mut *tx).await?;
        for (i, cr) in input.criteria.iter().enumerate() {
            insert_criterion(&mut tx, &new_id(), &copy, cr, i).await?;
        }
        if !u.free_competition_ids.is_empty() {
            sqlx::query(r#"UPDATE "Competition" SET "markingSchemeId"=$1 WHERE id = ANY($2)"#).bind(&copy).bind(&u.free_competition_ids).execute(&mut *tx).await?;
        }
        if !u.free_round_ids.is_empty() {
            sqlx::query(r#"UPDATE "Round" SET "schemeOverrideId"=$1 WHERE id = ANY($2)"#).bind(&copy).bind(&u.free_round_ids).execute(&mut *tx).await?;
        }
        let copy_crit = criteria_of(&mut tx, &copy).await?;
        let mut before = snapshot(&ex_name, &ex_name_ta, &ex_crit);
        before["fromSchemeId"] = json!(id);
        let mut after = snapshot(&new_name, &name_ta, &copy_crit);
        after["repointedCompetitionIds"] = json!(u.free_competition_ids);
        after["repointedRoundIds"] = json!(u.free_round_ids);
        audit::write(&mut tx, AuditEntry { actor: actor(&user), action: "scheme.version", entity_type: "MarkingScheme", entity_id: &copy, edition_id: Some(&edition_id), before: Some(before), after: Some(after), reason: None, ip: None }).await?;
        tx.commit().await?;
        return Ok(Json(json!({ "ok": true, "id": copy, "copied": true,
            "repointedCompetitions": u.free_competition_ids.len(), "repointedRounds": u.free_round_ids.len() })).into_response());
    }

    // No marks anywhere: safe to edit in place.
    let keep: Vec<String> = input.criteria.iter().filter_map(|c| c.id.clone()).collect();
    let known: HashSet<String> = sqlx::query_scalar::<_, String>(r#"SELECT id FROM "Criterion" WHERE "schemeId"=$1"#).bind(&id).fetch_all(&mut *tx).await?.into_iter().collect();
    sqlx::query(r#"DELETE FROM "Criterion" WHERE "schemeId"=$1 AND NOT (id = ANY($2))"#).bind(&id).bind(&keep).execute(&mut *tx).await?;
    sqlx::query(r#"UPDATE "MarkingScheme" SET name=$2,"nameTa"=$3 WHERE id=$1"#).bind(&id).bind(&input.name).bind(&name_ta).execute(&mut *tx).await?;
    for (i, cr) in input.criteria.iter().enumerate() {
        match &cr.id {
            Some(cid) if known.contains(cid) => {
                sqlx::query(r#"UPDATE "Criterion" SET name=$2,"nameTa"=$3,description=$4,"maxMarks"=($5::float8)::numeric,step=($6::float8)::numeric,"sortOrder"=$7 WHERE id=$1"#)
                    .bind(cid).bind(&cr.name).bind(none_if_empty(&cr.name_ta)).bind(none_if_empty(&cr.description)).bind(cr.max_marks).bind(cr.step).bind(i as i32)
                    .execute(&mut *tx).await?;
            }
            _ => insert_criterion(&mut tx, &new_id(), &id, cr, i).await?,
        }
    }
    let after_crit = criteria_of(&mut tx, &id).await?;
    audit::write(&mut tx, AuditEntry { actor: actor(&user), action: "scheme.update", entity_type: "MarkingScheme", entity_id: &id, edition_id: Some(&edition_id), before: Some(snapshot(&ex_name, &ex_name_ta, &ex_crit)), after: Some(snapshot(&input.name, &name_ta, &after_crit)), reason: None, ip: None }).await?;
    tx.commit().await?;
    Ok(Json(json!({ "ok": true, "id": id, "copied": false, "repointedCompetitions": 0, "repointedRounds": 0 })).into_response())
}

async fn duplicate_scheme(user: AuthUser, State(s): State<AppState>, Path(scheme_id): Path<String>) -> Result<Json<Value>, ApiError> {
    user.require(Action::SetupManage)?;
    let mut tx = s.db.begin().await?;
    let src: Option<(String, String, Option<String>)> = sqlx::query_as(r#"SELECT "editionId", name, "nameTa" FROM "MarkingScheme" WHERE id=$1"#).bind(&scheme_id).fetch_optional(&mut *tx).await?;
    let (edition_id, src_name, src_name_ta) = src.ok_or(ApiError::NotFound)?;
    let name = free_name(&mut tx, &edition_id, &src_name, |n| copy_suffix(&user.locale, n)).await?;
    let copy = new_id();
    sqlx::query(r#"INSERT INTO "MarkingScheme" (id,"editionId",name,"nameTa") VALUES ($1,$2,$3,$4)"#).bind(&copy).bind(&edition_id).bind(&name).bind(&src_name_ta).execute(&mut *tx).await?;
    let crit: Vec<(String, Option<String>, Option<String>, f64, f64, i32)> = sqlx::query_as(
        r#"SELECT name,"nameTa",description,"maxMarks"::float8,step::float8,"sortOrder" FROM "Criterion" WHERE "schemeId"=$1 ORDER BY "sortOrder", id"#,
    )
    .bind(&scheme_id).fetch_all(&mut *tx).await?;
    for c in &crit {
        sqlx::query(r#"INSERT INTO "Criterion" (id,"schemeId",name,"nameTa",description,"maxMarks",step,"sortOrder") VALUES ($1,$2,$3,$4,$5,($6::float8)::numeric,($7::float8)::numeric,$8)"#)
            .bind(new_id()).bind(&copy).bind(&c.0).bind(&c.1).bind(&c.2).bind(c.3).bind(c.4).bind(c.5)
            .execute(&mut *tx).await?;
    }
    let rows: Vec<CritRow> = crit.iter().map(|c| (c.0.clone(), c.1.clone(), c.3, c.4)).collect();
    audit::write(&mut tx, AuditEntry { actor: actor(&user), action: "scheme.duplicate", entity_type: "MarkingScheme", entity_id: &copy, edition_id: Some(&edition_id), before: Some(json!({ "fromSchemeId": scheme_id })), after: Some(snapshot(&name, &src_name_ta, &rows)), reason: None, ip: None }).await?;
    tx.commit().await?;
    Ok(ok_id(&copy))
}

async fn delete_scheme(user: AuthUser, State(s): State<AppState>, Path(scheme_id): Path<String>) -> Result<Json<Value>, ApiError> {
    user.require(Action::SetupManage)?;
    let mut tx = s.db.begin().await?;
    let row: Option<(String, String, Option<String>, i64, i64)> = sqlx::query_as(
        r#"SELECT "editionId", name, "nameTa",
             (SELECT COUNT(*) FROM "Competition" c WHERE c."markingSchemeId"=m.id),
             (SELECT COUNT(*) FROM "Round" r WHERE r."schemeOverrideId"=m.id)
           FROM "MarkingScheme" m WHERE id=$1 FOR UPDATE"#,
    )
    .bind(&scheme_id).fetch_optional(&mut *tx).await?;
    let (edition_id, name, name_ta, comps, rounds) = row.ok_or(ApiError::NotFound)?;
    if comps > 0 || rounds > 0 {
        return Err(ApiError::Conflict("inUse"));
    }
    let crit = criteria_of(&mut tx, &scheme_id).await?;
    sqlx::query(r#"DELETE FROM "MarkingScheme" WHERE id=$1"#).bind(&scheme_id).execute(&mut *tx).await?;
    audit::write(&mut tx, AuditEntry { actor: actor(&user), action: "scheme.delete", entity_type: "MarkingScheme", entity_id: &scheme_id, edition_id: Some(&edition_id), before: Some(snapshot(&name, &name_ta, &crit)), after: None, reason: None, ip: None }).await?;
    tx.commit().await?;
    Ok(ok())
}

#[derive(serde::Deserialize)]
struct EditionQ {
    #[serde(rename = "editionId")]
    edition_id: String,
}

async fn list_schemes(user: AuthUser, State(s): State<AppState>, Query(q): Query<EditionQ>) -> Result<Json<Value>, ApiError> {
    user.require(Action::SetupManage)?;
    let mut conn = s.db.acquire().await?;
    let rows: Vec<(String, String, Option<String>, i64, i64, i64, i64)> = sqlx::query_as(
        r#"SELECT m.id, m.name, m."nameTa",
             (SELECT COUNT(*) FROM "Criterion" c WHERE c."schemeId"=m.id),
             COALESCE((SELECT SUM(ROUND(c."maxMarks"*100)) FROM "Criterion" c WHERE c."schemeId"=m.id),0)::bigint,
             (SELECT COUNT(*) FROM "Competition" c WHERE c."markingSchemeId"=m.id),
             (SELECT COUNT(*) FROM "Round" r WHERE r."schemeOverrideId"=m.id)
           FROM "MarkingScheme" m WHERE m."editionId"=$1 ORDER BY m.name"#,
    )
    .bind(&q.edition_id).fetch_all(&mut *conn).await?;
    let mut items = Vec::with_capacity(rows.len());
    for r in rows {
        let u = scheme_usage(&mut conn, &r.0).await?.usage;
        items.push(json!({
            "id": r.0, "name": r.1, "nameTa": r.2, "criteriaCount": r.3, "total": r.4 as f64 / 100.0,
            "competitions": r.5, "rounds": r.6, "locked": u.locked_competitions + u.locked_rounds > 0,
        }));
    }
    Ok(Json(json!({ "items": items })))
}

#[derive(serde::Deserialize)]
struct IdQ {
    id: String,
}

async fn get_scheme(user: AuthUser, State(s): State<AppState>, Query(q): Query<IdQ>) -> Result<Json<Value>, ApiError> {
    user.require(Action::SetupManage)?;
    let mut conn = s.db.acquire().await?;
    let m: Option<(String, String, Option<String>)> = sqlx::query_as(r#"SELECT "editionId", name, "nameTa" FROM "MarkingScheme" WHERE id=$1"#).bind(&q.id).fetch_optional(&mut *conn).await?;
    let (edition_id, name, name_ta) = m.ok_or(ApiError::NotFound)?;
    let crit: Vec<(String, String, Option<String>, Option<String>, f64, f64)> = sqlx::query_as(
        r#"SELECT id, name, "nameTa", description, "maxMarks"::float8, step::float8 FROM "Criterion" WHERE "schemeId"=$1 ORDER BY "sortOrder", id"#,
    )
    .bind(&q.id).fetch_all(&mut *conn).await?;
    let usage = scheme_usage(&mut conn, &q.id).await?.usage;
    Ok(Json(json!({
        "id": q.id, "editionId": edition_id, "name": name, "nameTa": name_ta.unwrap_or_default(),
        "criteria": crit.iter().map(|c| json!({ "id": c.0, "name": c.1, "nameTa": c.2.clone().unwrap_or_default(),
            "description": c.3.clone().unwrap_or_default(), "maxMarks": c.4, "step": c.5 })).collect::<Vec<_>>(),
        "usage": usage,
    })))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn category_validation() {
        let ok = parse_category(&json!({ "code": " ab-1 ", "name": " Mid ", "nameTa": "  ", "description": null })).unwrap();
        assert_eq!((ok.code.as_str(), ok.name.as_str(), ok.name_ta), ("AB-1", "Mid", None));
        let e = parse_category(&json!({ "code": "a b", "name": "" })).unwrap_err();
        assert_eq!(e.get("code").map(String::as_str), Some("code"));
        assert_eq!(e.get("name").map(String::as_str), Some("invalid"));
        // No code is fine: one is made from the name when saving.
        assert_eq!(parse_category(&json!({ "code": "", "name": "x" })).unwrap().code, "");
        assert!(parse_category(&json!({ "code": "1234567890123", "name": "x" })).is_err());
    }

    #[test]
    fn competition_validation_coerces_numbers() {
        let c = parse_competition(&json!({ "code": "x", "name": "n", "markingSchemeId": "s", "winnerPlaces": "3" })).unwrap();
        assert_eq!((c.winner_places, c.code.as_str()), (Some(3), "X"));
        let e = parse_competition(&json!({ "code": "x", "name": "n", "markingSchemeId": "", "winnerPlaces": 11 })).unwrap_err();
        for k in ["winnerPlaces"] {
            assert_eq!(e.get(k).map(String::as_str), Some("invalid"), "{k}");
        }
        // Time is optional: left out keeps it, null removes it.
        let time = |v: Value| parse_competition(&v).map(|c| c.time);
        assert_eq!(time(json!({ "code": "x", "name": "n" })).unwrap(), None);
        assert_eq!(time(json!({ "code": "x", "name": "n", "timeMinutes": null })).unwrap(), Some((None, false)));
        assert_eq!(time(json!({ "code": "x", "name": "n", "timeMinutes": 3, "timePerChild": true })).unwrap(), Some((Some(3), true)));
        assert!(time(json!({ "code": "x", "name": "n", "timeMinutes": 0 })).is_err());
    }

    #[test]
    fn reorder_requires_each_id_once() {
        let ex = vec!["a".to_string(), "b".to_string()];
        assert!(same_id_set(&["b".into(), "a".into()], &ex));
        assert!(!same_id_set(&["a".into(), "a".into()], &ex));
        assert!(!same_id_set(&["a".into()], &ex));
        assert!(same_id_set(&[], &[]));
    }

    #[test]
    fn suffixes() {
        assert_eq!(version_suffix("en", 2), " (v2)");
        assert_eq!(copy_suffix("en", 2), " (copy)");
        assert_eq!(copy_suffix("en", 3), " (copy 3)");
    }
}
