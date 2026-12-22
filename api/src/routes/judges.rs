//! Judges and access codes: src/server/actions/judges.ts + queries/judges.ts.
use std::collections::HashMap;

use axum::{
    Json, Router,
    extract::{Query, State},
    http::StatusCode,
    response::{IntoResponse, Response},
    routing::{get, post},
};
use axum_extra::extract::cookie::CookieJar;
use chrono::{NaiveDateTime, Utc};
use serde_json::{Value, json};
use sqlx::{PgConnection, Row};

use super::{
    AppState,
    guard::csrf_guarded,
    planning::{actor, invalid, iso, key_err, locale_of, not_found, round_label},
    rooms_users::valid_email,
    seating::{current_edition, zoned_to_utc},
};
use crate::{
    audit::{self, AuditEntry},
    auth::{permissions::Action, session::AuthUser},
    error::ApiError,
    http::{new_id, ok},
    judge::codes,
};

pub fn routes() -> Router<AppState> {
    csrf_guarded(
        Router::new()
            .route("/api/judges/create-judge", post(create_judge))
            .route("/api/judges/update-judge", post(update_judge))
            .route("/api/judges/delete-judge", post(delete_judge))
            .route("/api/judges/assign-judge", post(assign_judge))
            .route("/api/judges/change-slot", post(change_slot))
            .route("/api/judges/unassign-judge", post(unassign_judge))
            .route("/api/judges/set-mark-source", post(set_mark_source))
            .route("/api/judges/generate-access-code", post(generate_access_code))
            .route("/api/judges/revoke-access-code", post(revoke_access_code))
            .route("/api/judges/get-judges-data", get(judges_data))
            .route("/api/judges/get-judge-progress", get(judge_progress))
            .route("/api/judges/get-judge-card-data", get(judge_card)),
    )
}

fn conflict(key: &str) -> Response {
    key_err(StatusCode::CONFLICT, key)
}
fn no_edition() -> Response {
    key_err(StatusCode::NOT_FOUND, "noEdition")
}
fn str_id<'a>(b: &'a Value, key: &str) -> Option<&'a str> {
    b.get(key).and_then(Value::as_str).filter(|s| !s.is_empty())
}
/// zod `int().min(1).max(99)`
fn slot_of(v: &Value) -> Option<i32> {
    v.as_f64().filter(|n| n.fract() == 0.0 && (1.0..=99.0).contains(n)).map(|n| n as i32)
}

/// Every judge write: permission, then the current edition, inside one transaction.
macro_rules! begin {
    ($s:expr, $user:expr, $jar:expr) => {{
        let mut tx = $s.db.begin().await?;
        let Some(edition) = current_edition(&mut tx, &$jar).await? else { return Ok(no_edition()) };
        (tx, edition)
    }};
}

async fn log(
    c: &mut PgConnection,
    user: &AuthUser,
    edition: &str,
    action: &str,
    entity: (&str, &str),
    before: Option<Value>,
    after: Option<Value>,
    reason: Option<&str>,
) -> Result<(), sqlx::Error> {
    audit::write(
        c,
        AuditEntry { actor: actor(user), action, entity_type: entity.0, entity_id: entity.1, edition_id: Some(edition), before, after, reason, ip: None },
    )
    .await
}

// ───────────────────────── judge CRUD ─────────────────────────

struct JudgeInput {
    name: String,
    title: Option<String>,
    phone: Option<String>,
    email: Option<String>,
}

fn parse_judge(b: &Value) -> Option<JudgeInput> {
    let text = |k: &str, max: usize| -> Result<Option<String>, ()> {
        match b.get(k) {
            None => Ok(None),
            Some(Value::String(s)) if s.trim().encode_utf16().count() <= max => Ok(Some(s.trim().to_string()).filter(|s| !s.is_empty())),
            _ => Err(()),
        }
    };
    let name = text("name", 120).ok()??;
    let email = text("email", 120).ok()?;
    if email.as_deref().is_some_and(|e| !valid_email(e)) {
        return None;
    }
    Some(JudgeInput { name, title: text("title", 60).ok()?, phone: text("phone", 40).ok()?, email })
}

fn judge_json(j: &JudgeInput) -> Value {
    json!({ "name": j.name, "title": j.title, "phone": j.phone, "email": j.email })
}

async fn create_judge(State(s): State<AppState>, user: AuthUser, jar: CookieJar, Json(body): Json<Value>) -> Result<Response, ApiError> {
    user.require(Action::JudgesManage)?;
    let Some(j) = parse_judge(&body) else { return Ok(invalid()) };
    let (mut tx, edition) = begin!(s, user, jar);
    let id = new_id();
    sqlx::query(r#"INSERT INTO "Judge" (id, "editionId", name, title, phone, email) VALUES ($1, $2, $3, $4, $5, $6)"#)
        .bind(&id)
        .bind(&edition)
        .bind(&j.name)
        .bind(&j.title)
        .bind(&j.phone)
        .bind(&j.email)
        .execute(&mut *tx)
        .await?;
    log(&mut tx, &user, &edition, "judge.create", ("Judge", &id), None, Some(judge_json(&j)), None).await?;
    tx.commit().await?;
    Ok(Json(json!({ "ok": true, "id": id })).into_response())
}

async fn update_judge(State(s): State<AppState>, user: AuthUser, jar: CookieJar, Json(body): Json<Value>) -> Result<Response, ApiError> {
    user.require(Action::JudgesManage)?;
    let (Some(j), Some(id)) = (parse_judge(&body), str_id(&body, "id")) else { return Ok(invalid()) };
    let (mut tx, edition) = begin!(s, user, jar);
    let Some(b) = sqlx::query(r#"SELECT name, title, phone, email FROM "Judge" WHERE id = $1 AND "editionId" = $2 FOR UPDATE"#)
        .bind(id)
        .bind(&edition)
        .fetch_optional(&mut *tx)
        .await?
    else {
        return Ok(not_found());
    };
    let before = json!({ "name": b.get::<String, _>("name"), "title": b.get::<Option<String>, _>("title"), "phone": b.get::<Option<String>, _>("phone"), "email": b.get::<Option<String>, _>("email") });
    sqlx::query(r#"UPDATE "Judge" SET name = $2, title = $3, phone = $4, email = $5 WHERE id = $1"#)
        .bind(id)
        .bind(&j.name)
        .bind(&j.title)
        .bind(&j.phone)
        .bind(&j.email)
        .execute(&mut *tx)
        .await?;
    log(&mut tx, &user, &edition, "judge.update", ("Judge", id), Some(before), Some(judge_json(&j)), None).await?;
    tx.commit().await?;
    Ok(ok().into_response())
}

async fn delete_judge(State(s): State<AppState>, user: AuthUser, jar: CookieJar, Json(body): Json<Value>) -> Result<Response, ApiError> {
    user.require(Action::JudgesManage)?;
    let Some(id) = str_id(&body, "id") else { return Ok(invalid()) };
    let (mut tx, edition) = begin!(s, user, jar);
    let Some((name, sheets)) = sqlx::query_as::<_, (String, i64)>(
        r#"SELECT name, (SELECT COUNT(*) FROM "MarkSheet" m WHERE m."judgeId" = j.id) FROM "Judge" j WHERE id = $1 AND "editionId" = $2 FOR UPDATE"#,
    )
    .bind(id)
    .bind(&edition)
    .fetch_optional(&mut *tx)
    .await?
    else {
        return Ok(not_found());
    };
    if sheets > 0 {
        return Ok(conflict("hasSheets"));
    }
    sqlx::query(r#"DELETE FROM "Judge" WHERE id = $1"#).bind(id).execute(&mut *tx).await?;
    log(&mut tx, &user, &edition, "judge.delete", ("Judge", id), Some(json!({ "name": name })), None, None).await?;
    tx.commit().await?;
    Ok(ok().into_response())
}

// ───────────────────────── assignments ─────────────────────────

const ROUND_IN_EDITION: &str = r#"SELECT r.id, r.status::text AS status, r."markSource"::text AS source FROM "Round" r
    JOIN "Competition" c ON c.id = r."competitionId" JOIN "AgeCategory" a ON a.id = c."ageCategoryId"
    WHERE r.id = $1 AND a."editionId" = $2 FOR UPDATE OF r"#;

fn closed(status: &str) -> bool {
    matches!(status, "LOCKED" | "PUBLISHED")
}

async fn assign_judge(State(s): State<AppState>, user: AuthUser, jar: CookieJar, Json(body): Json<Value>) -> Result<Response, ApiError> {
    user.require(Action::JudgesManage)?;
    let want = match body.get("slot") {
        None => Some(None),
        Some(v) => slot_of(v).map(Some),
    };
    let (Some(judge_id), Some(round_id), Some(want)) = (str_id(&body, "judgeId"), str_id(&body, "roundId"), want) else { return Ok(invalid()) };
    let (mut tx, edition) = begin!(s, user, jar);
    let judge: Option<String> = sqlx::query_scalar(r#"SELECT name FROM "Judge" WHERE id = $1 AND "editionId" = $2"#)
        .bind(judge_id)
        .bind(&edition)
        .fetch_optional(&mut *tx)
        .await?;
    let round = sqlx::query(ROUND_IN_EDITION).bind(round_id).bind(&edition).fetch_optional(&mut *tx).await?;
    let (Some(judge), Some(round)) = (judge, round) else { return Ok(not_found()) };
    if closed(round.get("status")) {
        return Ok(conflict("locked"));
    }
    let taken: Vec<(String, i32)> = sqlx::query_as(r#"SELECT "judgeId", slot FROM "JudgeAssignment" WHERE "roundId" = $1"#).bind(round_id).fetch_all(&mut *tx).await?;
    if taken.iter().any(|t| t.0 == judge_id) {
        return Ok(conflict("alreadyAssigned"));
    }
    let used = |n: i32| taken.iter().any(|t| t.1 == n);
    let slot = match want {
        Some(n) if used(n) => return Ok(conflict("slotTaken")),
        Some(n) => n,
        None => (1..).find(|n| !used(*n)).unwrap_or(1),
    };
    sqlx::query(r#"INSERT INTO "JudgeAssignment" (id, "judgeId", "roundId", slot) VALUES ($1, $2, $3, $4)"#)
        .bind(new_id())
        .bind(judge_id)
        .bind(round_id)
        .bind(slot)
        .execute(&mut *tx)
        .await?;
    log(&mut tx, &user, &edition, "judge.assign", ("Round", round_id), None, Some(json!({ "judgeId": judge_id, "judge": judge, "slot": slot })), None).await?;
    tx.commit().await?;
    Ok(Json(json!({ "ok": true, "slot": slot })).into_response())
}

struct Assignment {
    judge_id: String,
    round_id: String,
    slot: i32,
    status: String,
}

async fn load_assignment(c: &mut PgConnection, id: &str, edition: &str) -> Result<Option<Assignment>, sqlx::Error> {
    let row = sqlx::query(
        r#"SELECT x."judgeId", x."roundId", x.slot, r.status::text AS status FROM "JudgeAssignment" x
           JOIN "Judge" j ON j.id = x."judgeId" JOIN "Round" r ON r.id = x."roundId"
           WHERE x.id = $1 AND j."editionId" = $2 FOR UPDATE OF x, r"#,
    )
    .bind(id)
    .bind(edition)
    .fetch_optional(c)
    .await?;
    Ok(row.map(|r| Assignment { judge_id: r.get("judgeId"), round_id: r.get("roundId"), slot: r.get("slot"), status: r.get("status") }))
}

async fn change_slot(State(s): State<AppState>, user: AuthUser, jar: CookieJar, Json(body): Json<Value>) -> Result<Response, ApiError> {
    user.require(Action::JudgesManage)?;
    let (Some(id), Some(slot)) = (str_id(&body, "assignmentId"), body.get("slot").and_then(slot_of)) else { return Ok(invalid()) };
    let (mut tx, edition) = begin!(s, user, jar);
    let Some(a) = load_assignment(&mut tx, id, &edition).await? else { return Ok(not_found()) };
    if closed(&a.status) {
        return Ok(conflict("locked"));
    }
    let taken: Option<String> = sqlx::query_scalar(r#"SELECT id FROM "JudgeAssignment" WHERE "roundId" = $1 AND slot = $2 AND id <> $3"#)
        .bind(&a.round_id)
        .bind(slot)
        .bind(id)
        .fetch_optional(&mut *tx)
        .await?;
    if taken.is_some() {
        return Ok(conflict("slotTaken"));
    }
    sqlx::query(r#"UPDATE "JudgeAssignment" SET slot = $2 WHERE id = $1"#).bind(id).bind(slot).execute(&mut *tx).await?;
    log(&mut tx, &user, &edition, "judge.slot", ("Round", &a.round_id), Some(json!({ "judgeId": a.judge_id, "slot": a.slot })), Some(json!({ "judgeId": a.judge_id, "slot": slot })), None).await?;
    tx.commit().await?;
    Ok(ok().into_response())
}

async fn unassign_judge(State(s): State<AppState>, user: AuthUser, jar: CookieJar, Json(body): Json<Value>) -> Result<Response, ApiError> {
    user.require(Action::JudgesManage)?;
    let Some(id) = str_id(&body, "assignmentId") else { return Ok(invalid()) };
    let (mut tx, edition) = begin!(s, user, jar);
    let Some(a) = load_assignment(&mut tx, id, &edition).await? else { return Ok(not_found()) };
    if closed(&a.status) {
        return Ok(conflict("locked"));
    }
    let sheet: Option<String> = sqlx::query_scalar(r#"SELECT id FROM "MarkSheet" WHERE "roundId" = $1 AND "judgeId" = $2"#)
        .bind(&a.round_id)
        .bind(&a.judge_id)
        .fetch_optional(&mut *tx)
        .await?;
    if sheet.is_some() {
        return Ok(conflict("hasSheets"));
    }
    sqlx::query(r#"DELETE FROM "JudgeAssignment" WHERE id = $1"#).bind(id).execute(&mut *tx).await?;
    log(&mut tx, &user, &edition, "judge.unassign", ("Round", &a.round_id), Some(json!({ "judgeId": a.judge_id, "slot": a.slot })), None, None).await?;
    tx.commit().await?;
    Ok(ok().into_response())
}

async fn set_mark_source(State(s): State<AppState>, user: AuthUser, jar: CookieJar, Json(body): Json<Value>) -> Result<Response, ApiError> {
    user.require(Action::JudgesManage)?;
    let source = body.get("source").and_then(Value::as_str).filter(|v| matches!(*v, "PAPER" | "DIGITAL"));
    let reason = match body.get("reason") {
        None => Some(None),
        Some(Value::String(v)) if v.trim().encode_utf16().count() <= 500 => Some(Some(v.trim()).filter(|v| !v.is_empty())),
        _ => None,
    };
    let (Some(round_id), Some(source), Some(reason)) = (str_id(&body, "roundId"), source, reason) else { return Ok(invalid()) };
    let (mut tx, edition) = begin!(s, user, jar);
    let Some(round) = sqlx::query(ROUND_IN_EDITION).bind(round_id).bind(&edition).fetch_optional(&mut *tx).await? else { return Ok(not_found()) };
    let current: String = round.get("source");
    if current == source {
        return Ok(conflict("noChange"));
    }
    if closed(round.get("status")) {
        return Ok(conflict("locked"));
    }
    let to_paper = source == "PAPER";
    if to_paper && reason.is_none() {
        return Ok(key_err(StatusCode::UNPROCESSABLE_ENTITY, "reasonRequired"));
    }
    sqlx::query(r#"UPDATE "Round" SET "markSource" = $2::"MarkSource" WHERE id = $1"#).bind(round_id).bind(source).execute(&mut *tx).await?;
    log(&mut tx, &user, &edition, "round.markSource", ("Round", round_id), Some(json!({ "markSource": current })), Some(json!({ "markSource": source })), reason.filter(|_| to_paper)).await?;
    tx.commit().await?;
    Ok(ok().into_response())
}

// ───────────────────────── access codes ─────────────────────────

async fn judge_name(c: &mut PgConnection, id: &str, edition: &str) -> Result<Option<String>, sqlx::Error> {
    sqlx::query_scalar(r#"SELECT name FROM "Judge" WHERE id = $1 AND "editionId" = $2 FOR UPDATE"#).bind(id).bind(edition).fetch_optional(c).await
}

async fn generate_access_code(State(s): State<AppState>, user: AuthUser, jar: CookieJar, Json(body): Json<Value>) -> Result<Response, ApiError> {
    user.require(Action::JudgesManage)?;
    let time = |k: &str| body.get(k).and_then(Value::as_str).and_then(zoned_to_utc);
    let (Some(judge_id), Some(from), Some(until)) = (str_id(&body, "judgeId"), time("validFrom"), time("validUntil")) else { return Ok(invalid()) };
    let (mut tx, edition) = begin!(s, user, jar);
    let Some(name) = judge_name(&mut tx, judge_id, &edition).await? else { return Ok(not_found()) };
    let now = Utc::now().naive_utc();
    if until <= from || until <= now {
        return Ok(key_err(StatusCode::UNPROCESSABLE_ENTITY, "badWindow"));
    }
    // The plain code and link token are returned once and never stored.
    let code = codes::generate_code();
    let token = codes::generate_link_token();
    let revoked = sqlx::query(r#"UPDATE "AccessCode" SET "revokedAt" = $2 WHERE "judgeId" = $1 AND "revokedAt" IS NULL AND "validUntil" > $2"#)
        .bind(judge_id)
        .bind(now)
        .execute(&mut *tx)
        .await?
        .rows_affected();
    let id = new_id();
    sqlx::query(
        r#"INSERT INTO "AccessCode" (id, "judgeId", "codeHash", "linkTokenHash", "validFrom", "validUntil", "createdById")
           VALUES ($1, $2, $3, $4, $5, $6, $7)"#,
    )
    .bind(&id)
    .bind(judge_id)
    .bind(codes::hash_code(&code, &s.cfg.code_pepper))
    .bind(codes::hash_link_token(&token, &s.cfg.code_pepper))
    .bind(from)
    .bind(until)
    .bind(&user.id)
    .execute(&mut *tx)
    .await?;
    let after = json!({ "judgeId": judge_id, "judge": name, "validFrom": iso(from), "validUntil": iso(until), "revokedPrevious": revoked });
    log(&mut tx, &user, &edition, "accessCode.create", ("AccessCode", &id), None, Some(after), None).await?;
    tx.commit().await?;
    let base = std::env::var("APP_URL").unwrap_or_default();
    Ok(Json(json!({
        "ok": true,
        "code": codes::format_code(&code),
        "linkUrl": format!("{}/judge?t={token}", base.trim_end_matches('/')),
        "validFrom": iso(from),
        "validUntil": iso(until),
    }))
    .into_response())
}

async fn revoke_access_code(State(s): State<AppState>, user: AuthUser, jar: CookieJar, Json(body): Json<Value>) -> Result<Response, ApiError> {
    user.require(Action::JudgesManage)?;
    let Some(judge_id) = str_id(&body, "judgeId") else { return Ok(invalid()) };
    let (mut tx, edition) = begin!(s, user, jar);
    if judge_name(&mut tx, judge_id, &edition).await?.is_none() {
        return Ok(not_found());
    }
    let revoked = sqlx::query(r#"UPDATE "AccessCode" SET "revokedAt" = $2 WHERE "judgeId" = $1 AND "revokedAt" IS NULL"#)
        .bind(judge_id)
        .bind(Utc::now().naive_utc())
        .execute(&mut *tx)
        .await?
        .rows_affected();
    log(&mut tx, &user, &edition, "accessCode.revoke", ("Judge", judge_id), None, Some(json!({ "revoked": revoked })), None).await?;
    tx.commit().await?;
    Ok(Json(json!({ "ok": true, "revoked": revoked })).into_response())
}

// ───────────────────────── reads (any signed-in user, like the pages) ─────────────────────────

const ROUND_REF: &str = r#"r.id AS round_id, r.stage::text AS stage, r.sequence, r.status::text AS status, r."markSource"::text AS source, r."scheduledAt",
    c.name, c."nameTa", c."defaultJudges", a.name AS cat_name, a."nameTa" AS cat_ta, m.name AS room, m.building"#;
const ROUND_JOINS: &str = r#""Competition" c ON c.id = r."competitionId" JOIN "AgeCategory" a ON a.id = c."ageCategoryId" LEFT JOIN "Room" m ON m.id = r."roomId""#;

fn round_ref(r: &sqlx::postgres::PgRow, locale: &str) -> Value {
    let stage: String = r.get("stage");
    let room = r.get::<Option<String>, _>("room").map(|name| json!({ "name": name, "building": r.get::<Option<String>, _>("building") }));
    json!({
        "id": r.get::<String, _>("round_id"), "label": round_label(locale, &stage, r.get("sequence")), "stage": stage,
        "status": r.get::<String, _>("status"), "markSource": r.get::<String, _>("source"),
        "competition": { "name": r.get::<String, _>("name"), "nameTa": r.get::<Option<String>, _>("nameTa") },
        "category": { "name": r.get::<String, _>("cat_name"), "nameTa": r.get::<Option<String>, _>("cat_ta") },
        "room": room, "scheduledAt": r.get::<Option<NaiveDateTime>, _>("scheduledAt").map(iso),
    })
}

fn code_state(from: NaiveDateTime, until: NaiveDateTime, revoked: bool, now: NaiveDateTime) -> &'static str {
    match () {
        _ if revoked => "REVOKED",
        _ if until <= now => "EXPIRED",
        _ if from > now => "UPCOMING",
        _ => "ACTIVE",
    }
}

async fn judge_views(c: &mut PgConnection, edition: &str, locale: &str) -> Result<Vec<Value>, sqlx::Error> {
    let judges = sqlx::query(r#"SELECT id, name, title, phone, email FROM "Judge" WHERE "editionId" = $1 ORDER BY name"#)
        .bind(edition)
        .fetch_all(&mut *c)
        .await?;
    let sql = format!(
        r#"SELECT x.id, x.slot, x."judgeId", s.status::text AS sheet, {ROUND_REF} FROM "JudgeAssignment" x
           JOIN "Judge" j ON j.id = x."judgeId" JOIN "Round" r ON r.id = x."roundId" JOIN {ROUND_JOINS}
           LEFT JOIN "MarkSheet" s ON s."roundId" = x."roundId" AND s."judgeId" = x."judgeId"
           WHERE j."editionId" = $1 ORDER BY r."scheduledAt", x.id"#
    );
    let assignments = sqlx::query(sqlx::AssertSqlSafe(sql)).bind(edition).fetch_all(&mut *c).await?;
    let code_rows = sqlx::query(
        r#"SELECT DISTINCT ON (a."judgeId") a."judgeId", a."validFrom", a."validUntil", a."revokedAt", a."lastUsedAt"
           FROM "AccessCode" a JOIN "Judge" j ON j.id = a."judgeId" WHERE j."editionId" = $1 ORDER BY a."judgeId", a."createdAt" DESC"#,
    )
    .bind(edition)
    .fetch_all(c)
    .await?;
    let now = Utc::now().naive_utc();
    Ok(judges
        .iter()
        .map(|j| {
            let id: String = j.get("id");
            let mine: Vec<Value> = assignments
                .iter()
                .filter(|a| a.get::<String, _>("judgeId") == id)
                .map(|a| json!({ "id": a.get::<String, _>("id"), "slot": a.get::<i32, _>("slot"), "round": round_ref(a, locale), "sheet": a.get::<Option<String>, _>("sheet").unwrap_or_else(|| "NONE".into()) }))
                .collect();
            let submitted = mine.iter().filter(|a| a["sheet"] == "SUBMITTED").count();
            let code = match code_rows.iter().find(|k| k.get::<String, _>("judgeId") == id) {
                Some(k) => {
                    let (from, until): (NaiveDateTime, NaiveDateTime) = (k.get("validFrom"), k.get("validUntil"));
                    let revoked = k.get::<Option<NaiveDateTime>, _>("revokedAt").is_some();
                    json!({ "state": code_state(from, until, revoked, now), "validFrom": iso(from), "validUntil": iso(until), "lastUsedAt": k.get::<Option<NaiveDateTime>, _>("lastUsedAt").map(iso) })
                }
                None => json!({ "state": "NONE", "validFrom": null, "validUntil": null, "lastUsedAt": null }),
            };
            json!({
                "id": id, "name": j.get::<String, _>("name"), "title": j.get::<Option<String>, _>("title"),
                "phone": j.get::<Option<String>, _>("phone"), "email": j.get::<Option<String>, _>("email"),
                "assignments": mine, "submitted": submitted, "code": code,
            })
        })
        .collect())
}

async fn judges_data(State(s): State<AppState>, user: AuthUser, jar: CookieJar, Query(q): Query<HashMap<String, String>>) -> Result<Response, ApiError> {
    user.require(Action::JudgesManage)?;
    let Some(edition) = q.get("editionId").filter(|v| !v.is_empty()) else { return Ok(invalid()) };
    let locale = locale_of(&q, &jar);
    let mut c = s.db.acquire().await?;
    let judges = judge_views(&mut c, edition, locale).await?;
    let sql = format!(
        r#"SELECT {ROUND_REF},
             (SELECT COUNT(*) FROM "JudgeAssignment" x WHERE x."roundId" = r.id) AS judge_count,
             (SELECT COUNT(*) FROM "MarkSheet" x WHERE x."roundId" = r.id AND x.status::text = 'SUBMITTED') AS submitted
           FROM "Round" r JOIN {ROUND_JOINS} WHERE a."editionId" = $1 ORDER BY a."sortOrder", c."sortOrder", r.sequence"#
    );
    let rounds: Vec<Value> = sqlx::query(sqlx::AssertSqlSafe(sql))
        .bind(edition)
        .fetch_all(&mut *c)
        .await?
        .iter()
        .map(|r| {
            let mut v = round_ref(r, locale);
            v["defaultJudges"] = json!(r.get::<i32, _>("defaultJudges"));
            v["judgeCount"] = json!(r.get::<i64, _>("judge_count"));
            v["submittedSheets"] = json!(r.get::<i64, _>("submitted"));
            v
        })
        .collect();
    Ok(Json(json!({ "judges": judges, "rounds": rounds })).into_response())
}

async fn judge_progress(State(s): State<AppState>, _user: AuthUser, Query(q): Query<HashMap<String, String>>) -> Result<Response, ApiError> {
    let Some(edition) = q.get("editionId").filter(|v| !v.is_empty()) else { return Ok(invalid()) };
    let mut c = s.db.acquire().await?;
    let items: Vec<Value> = judge_views(&mut c, edition, "en")
        .await?
        .into_iter()
        .map(|j| json!({ "judgeId": j["id"], "name": j["name"], "assigned": j["assignments"].as_array().map_or(0, Vec::len), "submitted": j["submitted"] }))
        .collect();
    let total = items.len();
    Ok(Json(json!({ "items": items, "total": total })).into_response())
}

async fn judge_card(State(s): State<AppState>, user: AuthUser, jar: CookieJar, Query(q): Query<HashMap<String, String>>) -> Result<Response, ApiError> {
    user.require(Action::JudgesManage)?;
    let get = |k: &str| q.get(k).filter(|v| !v.is_empty());
    let (Some(edition), Some(judge_id)) = (get("editionId"), get("judgeId")) else { return Ok(invalid()) };
    let locale = locale_of(&q, &jar);
    let mut c = s.db.acquire().await?;
    let Some(j) = judge_views(&mut c, edition, locale).await?.into_iter().find(|j| j["id"] == json!(judge_id)) else { return Ok(not_found()) };
    let assignments: Vec<Value> = j["assignments"].as_array().map(|a| a.iter().map(|a| json!({ "slot": a["slot"], "round": a["round"] })).collect()).unwrap_or_default();
    Ok(Json(json!({ "id": j["id"], "name": j["name"], "title": j["title"], "assignments": assignments })).into_response())
}
