//! Planning, rounds, advancement: src/server/actions/{planning,rounds,advancement}.ts + queries/planning.ts.
use std::collections::{HashMap, HashSet};
use std::sync::LazyLock;

use axum::{
    Json, Router,
    extract::{Query, State},
    http::StatusCode,
    response::{IntoResponse, Response},
    routing::{get, post},
};
use axum_extra::extract::cookie::CookieJar;
use chrono::NaiveDateTime;
use serde_json::{Map, Value, json};
use sqlx::{PgConnection, Row};

use super::{AppState, guard::csrf_guarded};
use crate::{
    audit::{self, Actor, AuditEntry},
    auth::{permissions::Action, session::AuthUser},
    domain::{
        share_out::share_out,
        advancement::{AdvEntry, AdvHeat, compute_advancement},
        heats::heat_label,
        round_label::{RoundLabelParts, round_label_parts},
    },
    error::ApiError,
    http::{new_id, ok},
};

pub fn routes() -> Router<AppState> {
    csrf_guarded(
        Router::new()
            .route("/api/planning/save-plan", post(save_plan))
            .route("/api/rounds/clear-plan", post(clear_plan))
        .route("/api/planning/set-advance", post(set_advance))
        .route("/api/planning/drop-heat", post(drop_heat))
            .route("/api/advancement/confirm-advancement", post(confirm_advancement))
            .route("/api/planning/get-counts-matrix", get(counts_matrix))
            .route("/api/planning/get-planner-data", get(planner_data))
            .route("/api/planning/get-round-rows", get(round_rows))
            .route("/api/planning/get-heat-blocks", get(heat_blocks)),
    )
}

// ───────────────────────── shared with seating.rs ─────────────────────────

pub(super) fn actor(u: &AuthUser) -> Actor {
    Actor { kind: "user", id: Some(u.id.clone()), name: Some(u.name.clone()) }
}

pub(super) fn key_err(status: StatusCode, key: &str) -> Response {
    (status, Json(json!({ "ok": false, "error": key }))).into_response()
}

pub(super) fn invalid() -> Response {
    key_err(StatusCode::UNPROCESSABLE_ENTITY, "invalid")
}
pub(super) fn not_found() -> Response {
    key_err(StatusCode::NOT_FOUND, "notFound")
}
fn conflict(key: &str) -> Response {
    key_err(StatusCode::CONFLICT, key)
}

pub(super) fn iso(t: NaiveDateTime) -> String {
    t.format("%Y-%m-%dT%H:%M:%S%.3fZ").to_string()
}

/// `?locale=` wins, else the UI's `cm_locale` cookie.
pub(super) fn locale_of(q: &HashMap<String, String>, jar: &CookieJar) -> &'static str {
    match q.get("locale").map(String::as_str).or_else(|| jar.get("cm_locale").map(|c| c.value())) {
        Some("ta") => "ta",
        _ => "en",
    }
}

pub(super) fn localized(locale: &str, en: String, ta: Option<String>) -> String {
    match ta {
        Some(t) if locale == "ta" && !t.is_empty() => t,
        _ => en,
    }
}

/// Round names come from the same message files the frontend uses.
pub(super) fn round_label(locale: &str, stage: &str, sequence: i32) -> String {
    static EN: LazyLock<Value> = LazyLock::new(|| serde_json::from_str(include_str!("../../../messages/en/common.json")).expect("en/common.json"));
    static TA: LazyLock<Value> = LazyLock::new(|| serde_json::from_str(include_str!("../../../messages/ta/common.json")).expect("ta/common.json"));
    let m = &(if locale == "ta" { &TA } else { &EN })["round"];
    let text = |k: &str| m[k].as_str().unwrap_or_default().to_string();
    match round_label_parts(stage, sequence.into()) {
        RoundLabelParts::Single => text("single"),
        RoundLabelParts::Final => text("final"),
        RoundLabelParts::Heat { letter } => text("heat").replace("{letter}", &letter),
    }
}

// ───────────────────────── helpers ─────────────────────────

/// Optional trimmed reason, max 300. `Err` = invalid; empty counts as "no reason".
fn opt_reason(b: &Value) -> Result<Option<String>, ()> {
    match b.get("reason") {
        None => Ok(None),
        Some(Value::String(s)) if s.trim().encode_utf16().count() <= 300 => Ok(Some(s.trim().to_string()).filter(|s| !s.is_empty())),
        _ => Err(()),
    }
}

fn str_id<'a>(b: &'a Value, key: &str) -> Option<&'a str> {
    b.get(key).and_then(Value::as_str).filter(|s| !s.is_empty())
}

/// zod `int().min(1).max(100).nullable()`
fn advance_value(v: &Value) -> Result<Option<i32>, ()> {
    if v.is_null() {
        return Ok(None);
    }
    v.as_f64().filter(|n| n.fract() == 0.0 && (1.0..=100.0).contains(n)).map(|n| Some(n as i32)).ok_or(())
}

struct Comp {
    format: Option<String>,
    advance_per_heat: Option<i32>,
    edition_id: String,
}

/// Locks the competition row so two planners cannot interleave.
async fn load_comp(c: &mut PgConnection, id: &str) -> Result<Option<Comp>, sqlx::Error> {
    let row = sqlx::query(
        r#"SELECT c.format::text AS format, c."advancePerHeat", a."editionId" FROM "Competition" c
           JOIN "AgeCategory" a ON a.id = c."ageCategoryId" WHERE c.id = $1 FOR UPDATE OF c"#,
    )
    .bind(id)
    .fetch_optional(c)
    .await?;
    Ok(row.map(|r| Comp { format: r.get("format"), advance_per_heat: r.get("advancePerHeat"), edition_id: r.get("editionId") }))
}

struct RoundState {
    id: String,
    stage: String,
    label: String,
    sequence: i32,
    status: String,
    advance_count: Option<i32>,
    seats: i64,
}

async fn rounds_of(c: &mut PgConnection, competition_id: &str) -> Result<Vec<RoundState>, sqlx::Error> {
    let rows = sqlx::query(
        r#"SELECT r.id, r.stage::text AS stage, r.label, r.sequence, r.status::text AS status, r."advanceCount",
                  (SELECT COUNT(*) FROM "RoundSeat" s WHERE s."roundId" = r.id) AS seats
           FROM "Round" r WHERE r."competitionId" = $1 ORDER BY r.sequence FOR UPDATE OF r"#,
    )
    .bind(competition_id)
    .fetch_all(c)
    .await?;
    Ok(rows
        .into_iter()
        .map(|r| RoundState {
            id: r.get("id"),
            stage: r.get("stage"),
            label: r.get("label"),
            sequence: r.get("sequence"),
            status: r.get("status"),
            advance_count: r.get("advanceCount"),
            seats: r.get("seats"),
        })
        .collect())
}

/// `frozen` = marking started; `seated` = edits need a reason.
fn plan_lock(rounds: &[RoundState]) -> Option<&'static str> {
    if rounds.iter().any(|r| matches!(r.status.as_str(), "MARKING" | "LOCKED" | "PUBLISHED")) {
        Some("frozen")
    } else if rounds.iter().any(|r| r.status == "SEATED") {
        Some("seated")
    } else {
        None
    }
}

async fn insert_seats(c: &mut PgConnection, round_id: &str, participation_ids: &[String]) -> Result<(), sqlx::Error> {
    for (i, p) in participation_ids.iter().enumerate() {
        sqlx::query(r#"INSERT INTO "RoundSeat" (id, "roundId", "participationId", "seatNumber") VALUES ($1, $2, $3, $4)"#)
            .bind(new_id())
            .bind(round_id)
            .bind(p)
            .bind(i as i32 + 1)
            .execute(&mut *c)
            .await?;
    }
    Ok(())
}

// ───────────────────────── save-plan ─────────────────────────

struct Plan {
    competition_id: String,
    format: &'static str,
    advance_per_heat: Option<i32>,
    heat_advance: Option<Vec<Option<i32>>>,
    heats: Vec<Vec<String>>,
    reason: Option<String>,
    options: Option<Value>,
    scheme_id: Option<String>,
}

fn parse_plan(b: &Value) -> Option<Plan> {
    let competition_id = str_id(b, "competitionId")?.to_string();
    let format = match b.get("format")?.as_str()? {
        "SINGLE" => "SINGLE",
        "HEATS_FINAL" => "HEATS_FINAL",
        _ => return None,
    };
    let advance_per_heat = advance_value(b.get("advancePerHeat")?).ok()?;
    let heat_advance = match b.get("heatAdvance") {
        None => None,
        Some(v) => Some(v.as_array()?.iter().map(advance_value).collect::<Result<Vec<_>, _>>().ok()?),
    };
    let heats = b.get("heats")?.as_array()?;
    if heats.is_empty() || heats.len() > 60 {
        return None;
    }
    let heats = heats
        .iter()
        .map(|h| h.as_array()?.iter().map(|v| v.as_str().filter(|s| !s.is_empty()).map(String::from)).collect::<Option<Vec<_>>>())
        .collect::<Option<Vec<_>>>()?;
    let options = match b.get("options") {
        None => None,
        Some(v) if v.is_object() => Some(v.clone()),
        _ => return None,
    };
    Some(Plan { competition_id, format, advance_per_heat, heat_advance, heats, reason: opt_reason(b).ok()?, options, scheme_id: str_id(b, "markingSchemeId").map(String::from) })
}

async fn save_plan(State(s): State<AppState>, user: AuthUser, Json(body): Json<Value>) -> Result<Response, ApiError> {
    user.require(Action::PlanningManage)?;
    let Some(d) = parse_plan(&body) else { return Ok(invalid()) };
    let single = d.format == "SINGLE";
    if (single && d.heats.len() != 1) || (!single && (d.heats.len() < 2 || d.advance_per_heat.is_none())) {
        return Ok(invalid());
    }
    if d.heats.iter().any(Vec::is_empty) {
        return Ok(key_err(StatusCode::UNPROCESSABLE_ENTITY, "emptyHeat"));
    }

    let mut tx = s.db.begin().await?;
    let Some(comp) = load_comp(&mut tx, &d.competition_id).await? else { return Ok(not_found()) };
    let rounds = rounds_of(&mut tx, &d.competition_id).await?;
    let lock = plan_lock(&rounds);
    if lock == Some("frozen") {
        return Ok(conflict("frozen"));
    }
    if lock == Some("seated") && d.reason.is_none() {
        return Ok(key_err(StatusCode::UNPROCESSABLE_ENTITY, "reasonRequired"));
    }

    let valid: HashSet<String> = sqlx::query_scalar::<_, String>(
        r#"SELECT p.id FROM "Participation" p JOIN "Entry" e ON e.id = p."entryId"
           WHERE p."competitionId" = $1 AND NOT p.withdrawn AND e."editionId" = $2 AND e.status::text = 'REGISTERED'"#,
    )
    .bind(&d.competition_id)
    .bind(&comp.edition_id)
    .fetch_all(&mut *tx)
    .await?
    .into_iter()
    .collect();
    let placed: Vec<&String> = d.heats.iter().flatten().collect();
    if placed.iter().collect::<HashSet<_>>().len() != placed.len() || placed.len() != valid.len() || placed.iter().any(|id| !valid.contains(*id)) {
        return Ok(conflict("participantsChanged"));
    }

    let before: Vec<Value> = rounds
        .iter()
        .map(|r| json!({ "stage": r.stage, "label": r.label, "status": r.status, "seats": r.seats, "advanceCount": r.advance_count }))
        .collect();

    if let Some(scheme) = &d.scheme_id {
        let changed = sqlx::query(r#"UPDATE "Competition" SET "markingSchemeId" = $2 WHERE id = $1 AND EXISTS (SELECT 1 FROM "MarkingScheme" WHERE id = $2 AND "editionId" = $3)"#)
            .bind(&d.competition_id)
            .bind(scheme)
            .bind(&comp.edition_id)
            .execute(&mut *tx)
            .await?;
        if changed.rows_affected() == 0 {
            return Ok(invalid());
        }
    }

    // Who is in the final comes from the heat results, so a re-plan empties it but keeps its room and time.
    sqlx::query(r#"DELETE FROM "Round" WHERE "competitionId" = $1 AND CASE WHEN stage::text = 'FINAL' THEN $3 ELSE sequence > $2 END"#)
        .bind(&d.competition_id)
        .bind(d.heats.len() as i32)
        .bind(single)
        .execute(&mut *tx)
        .await?;
    sqlx::query(r#"DELETE FROM "RoundSeat" WHERE "roundId" IN (SELECT id FROM "Round" WHERE "competitionId" = $1 AND stage::text = 'FINAL')"#)
        .bind(&d.competition_id)
        .execute(&mut *tx)
        .await?;
    // out of the way of the heats' numbers
    sqlx::query(r#"UPDATE "Round" SET sequence = 1000, status = 'DRAFT' WHERE "competitionId" = $1 AND stage::text = 'FINAL'"#)
        .bind(&d.competition_id)
        .execute(&mut *tx)
        .await?;

    let stage = if single { "SINGLE" } else { "HEAT" };
    for (i, ids) in d.heats.iter().enumerate() {
        let sequence = i as i32 + 1;
        let label = if single { "Single".to_string() } else { format!("Heat {}", heat_label(i)) };
        let advance = if single { None } else { d.heat_advance.as_ref().and_then(|a| a.get(i).copied().flatten()) };
        let found = rounds.iter().find(|r| r.sequence == sequence && r.stage != "FINAL");
        let round_id = match found {
            Some(r) => {
                sqlx::query(r#"UPDATE "Round" SET stage = $2::"RoundStage", label = $3, "advanceCount" = $4 WHERE id = $1"#)
                    .bind(&r.id)
                    .bind(stage)
                    .bind(&label)
                    .bind(advance)
                    .execute(&mut *tx)
                    .await?;
                r.id.clone()
            }
            None => {
                let id = new_id();
                sqlx::query(r#"INSERT INTO "Round" (id, "competitionId", stage, label, sequence, "advanceCount") VALUES ($1, $2, $3::"RoundStage", $4, $5, $6)"#)
                    .bind(&id)
                    .bind(&d.competition_id)
                    .bind(stage)
                    .bind(&label)
                    .bind(sequence)
                    .bind(advance)
                    .execute(&mut *tx)
                    .await?;
                id
            }
        };
        // Same people in the round (say only the scheme was added): keep their seats and attendance.
        let seated: Vec<String> = sqlx::query_scalar(r#"SELECT "participationId" FROM "RoundSeat" WHERE "roundId" = $1"#).bind(&round_id).fetch_all(&mut *tx).await?;
        if seated.len() != ids.len() || !ids.iter().all(|p| seated.contains(p)) {
            sqlx::query(r#"DELETE FROM "RoundSeat" WHERE "roundId" = $1"#).bind(&round_id).execute(&mut *tx).await?;
            insert_seats(&mut tx, &round_id, ids).await?;
        }
    }

    if !single {
        let after_heats = d.heats.len() as i32 + 1;
        let moved = sqlx::query(r#"UPDATE "Round" SET sequence = $2 WHERE "competitionId" = $1 AND stage::text = 'FINAL'"#)
            .bind(&d.competition_id)
            .bind(after_heats)
            .execute(&mut *tx)
            .await?;
        if moved.rows_affected() == 0 {
            insert_final(&mut tx, &d.competition_id, after_heats).await?;
        }
    }

    sqlx::query(r#"UPDATE "Competition" SET format = $2::"CompetitionFormat", "advancePerHeat" = $3 WHERE id = $1"#)
        .bind(&d.competition_id)
        .bind(d.format)
        .bind(if single { None } else { d.advance_per_heat })
        .execute(&mut *tx)
        .await?;

    let mut after = Map::new();
    after.insert("format".into(), json!(d.format));
    after.insert("advancePerHeat".into(), json!(d.advance_per_heat));
    after.insert("heatSizes".into(), json!(d.heats.iter().map(Vec::len).collect::<Vec<_>>()));
    if let Some(a) = &d.heat_advance {
        after.insert("heatAdvance".into(), json!(a));
    }
    if let Some(o) = &d.options {
        after.insert("options".into(), o.clone());
    }
    audit::write(
        &mut tx,
        AuditEntry {
            actor: actor(&user),
            action: if lock == Some("seated") { "plan.override" } else { "plan.save" },
            entity_type: "Competition",
            entity_id: &d.competition_id,
            edition_id: Some(&comp.edition_id),
            before: Some(json!({ "format": comp.format, "advancePerHeat": comp.advance_per_heat, "rounds": before })),
            after: Some(Value::Object(after)),
            reason: d.reason.as_deref(),
            ip: None,
        },
    )
    .await?;
    super::timetable::apply_times(&mut tx, &comp.edition_id).await?;
    tx.commit().await?;
    Ok(ok().into_response())
}

// ───────────────────────── clear-plan ─────────────────────────

async fn clear_plan(State(s): State<AppState>, user: AuthUser, Json(body): Json<Value>) -> Result<Response, ApiError> {
    user.require(Action::PlanningManage)?;
    let (Some(id), Ok(reason)) = (str_id(&body, "competitionId"), opt_reason(&body)) else { return Ok(invalid()) };
    let mut tx = s.db.begin().await?;
    let Some(comp) = load_comp(&mut tx, id).await? else { return Ok(not_found()) };
    let rounds = rounds_of(&mut tx, id).await?;
    let lock = plan_lock(&rounds);
    if lock == Some("frozen") {
        return Ok(conflict("frozen"));
    }
    if lock == Some("seated") && reason.is_none() {
        return Ok(key_err(StatusCode::UNPROCESSABLE_ENTITY, "reasonRequired"));
    }
    sqlx::query(r#"DELETE FROM "Round" WHERE "competitionId" = $1"#).bind(id).execute(&mut *tx).await?;
    sqlx::query(r#"UPDATE "Competition" SET format = NULL, "advancePerHeat" = NULL WHERE id = $1"#).bind(id).execute(&mut *tx).await?;
    let before: Vec<Value> = rounds.iter().map(|r| json!({ "stage": r.stage, "label": r.label, "status": r.status, "seats": r.seats })).collect();
    audit::write(
        &mut tx,
        AuditEntry {
            actor: actor(&user),
            action: "plan.clear",
            entity_type: "Competition",
            entity_id: id,
            edition_id: Some(&comp.edition_id),
            before: Some(json!({ "format": comp.format, "rounds": before })),
            after: None,
            reason: reason.as_deref(),
            ip: None,
        },
    )
    .await?;
    tx.commit().await?;
    Ok(ok().into_response())
}

// ───────────────────────── set-advance ─────────────────────────

/// How many go through can still change after marking: seats and marks are untouched.
/// Only a final that has already been seated or started closes it.
async fn set_advance(State(s): State<AppState>, user: AuthUser, Json(body): Json<Value>) -> Result<Response, ApiError> {
    user.require(Action::PlanningManage)?;
    let count = |v: &Value| v.as_i64().and_then(|n| i32::try_from(n).ok()).filter(|n| *n >= 1);
    let (Some(id), Some(per_heat), Some(list)) = (str_id(&body, "competitionId"), count(&body["advancePerHeat"]), body["heatAdvance"].as_array()) else {
        return Ok(invalid());
    };
    if list.iter().any(|v| !v.is_null() && count(v).is_none()) {
        return Ok(invalid());
    }
    let mut tx = s.db.begin().await?;
    let Some(comp) = load_comp(&mut tx, id).await? else { return Ok(not_found()) };
    if comp.format.as_deref() != Some("HEATS_FINAL") {
        return Ok(conflict("notHeats"));
    }
    let rounds = rounds_of(&mut tx, id).await?;
    if rounds.iter().any(|r| r.stage == "FINAL" && r.status != "DRAFT") {
        return Ok(conflict("finalSeated"));
    }
    let heats: Vec<&RoundState> = rounds.iter().filter(|r| r.stage == "HEAT").collect();
    if heats.len() != list.len() {
        return Ok(conflict("participantsChanged"));
    }
    sqlx::query(r#"UPDATE "Competition" SET "advancePerHeat" = $2 WHERE id = $1"#).bind(id).bind(per_heat).execute(&mut *tx).await?;
    for (heat, v) in heats.iter().zip(list) {
        sqlx::query(r#"UPDATE "Round" SET "advanceCount" = $2 WHERE id = $1"#).bind(&heat.id).bind(count(v)).execute(&mut *tx).await?;
    }
    audit::write(
        &mut tx,
        AuditEntry {
            actor: actor(&user),
            action: "plan.advance",
            entity_type: "Competition",
            entity_id: id,
            edition_id: Some(&comp.edition_id),
            before: Some(json!({ "advancePerHeat": comp.advance_per_heat, "heatAdvance": heats.iter().map(|h| h.advance_count).collect::<Vec<_>>() })),
            after: Some(json!({ "advancePerHeat": per_heat, "heatAdvance": list })),
            reason: None,
            ip: None,
        },
    )
    .await?;
    tx.commit().await?;
    Ok(ok().into_response())
}

// ───────────────────────── drop-heat ─────────────────────────

/// Competition day: one heat is dropped and its people join the heats not yet marked.
/// Everyone else keeps their heat and seat; moved seats keep their attendance.
async fn drop_heat(State(s): State<AppState>, user: AuthUser, Json(body): Json<Value>) -> Result<Response, ApiError> {
    user.require(Action::PlanningManage)?;
    let (Some(id), Some(round_id), Ok(reason)) = (str_id(&body, "competitionId"), str_id(&body, "roundId"), opt_reason(&body)) else { return Ok(invalid()) };
    let mut tx = s.db.begin().await?;
    let Some(comp) = load_comp(&mut tx, id).await? else { return Ok(not_found()) };
    if comp.format.as_deref() != Some("HEATS_FINAL") {
        return Ok(conflict("notHeats"));
    }
    let rounds = rounds_of(&mut tx, id).await?;
    if rounds.iter().any(|r| r.stage == "FINAL" && r.status != "DRAFT") {
        return Ok(conflict("finalSeated"));
    }
    let heats: Vec<&RoundState> = rounds.iter().filter(|r| r.stage == "HEAT").collect();
    if heats.len() < 3 {
        return Ok(conflict("twoHeats"));
    }
    let open = |r: &RoundState| matches!(r.status.as_str(), "DRAFT" | "SEATED");
    let Some(dropped) = heats.iter().find(|h| h.id == round_id) else { return Ok(not_found()) };
    let others: Vec<&&RoundState> = heats.iter().filter(|h| h.id != round_id && open(h)).collect();
    if !open(dropped) || others.is_empty() {
        return Ok(conflict("frozen"));
    }
    let seated = dropped.status == "SEATED" || others.iter().any(|h| h.status == "SEATED");
    if seated && reason.is_none() {
        return Ok(key_err(StatusCode::UNPROCESSABLE_ENTITY, "reasonRequired"));
    }

    let rows = sqlx::query(
        r#"SELECT s.id, s."roundId", s."seatNumber", e.school FROM "RoundSeat" s
           JOIN "Participation" p ON p.id = s."participationId" JOIN "Entry" e ON e.id = p."entryId"
           WHERE s."roundId" = ANY($1) ORDER BY e."indexSeq", e."indexNumber""#,
    )
    .bind(heats.iter().map(|h| h.id.clone()).collect::<Vec<_>>())
    .fetch_all(&mut *tx)
    .await?;
    let mut by_heat: HashMap<String, Vec<_>> = HashMap::new();
    for r in &rows {
        by_heat.entry(r.get("roundId")).or_default().push(r);
    }
    let none = Vec::new();
    let of = |round: &str| by_heat.get(round).unwrap_or(&none).clone();
    let schools: Vec<Vec<String>> = others.iter().map(|h| of(&h.id).iter().map(|r| r.get("school")).collect()).collect();
    let moving: Vec<(String, String)> = of(&dropped.id).iter().map(|r| (r.get("id"), r.get("school"))).collect();
    let targets = share_out(&schools, &moving.iter().map(|m| m.1.clone()).collect::<Vec<_>>());
    let mut next: Vec<i32> = others.iter().map(|h| of(&h.id).iter().map(|r| r.get::<i32, _>("seatNumber")).max().unwrap_or(0)).collect();
    for ((seat, _), to) in moving.iter().zip(&targets) {
        next[*to] += 1;
        sqlx::query(r#"UPDATE "RoundSeat" SET "roundId" = $2, "seatNumber" = $3 WHERE id = $1"#)
            .bind(seat)
            .bind(&others[*to].id)
            .bind(next[*to])
            .execute(&mut *tx)
            .await?;
    }
    sqlx::query(r#"DELETE FROM "Round" WHERE id = $1"#).bind(&dropped.id).execute(&mut *tx).await?;
    // heats are lettered by position, so later ones move up
    for heat in heats.iter().filter(|h| h.sequence > dropped.sequence) {
        sqlx::query(r#"UPDATE "Round" SET sequence = $2, label = $3 WHERE id = $1"#)
            .bind(&heat.id)
            .bind(heat.sequence - 1)
            .bind(format!("Heat {}", heat_label((heat.sequence - 2).max(0) as usize)))
            .execute(&mut *tx)
            .await?;
    }
    audit::write(
        &mut tx,
        AuditEntry {
            actor: actor(&user),
            action: "plan.dropHeat",
            entity_type: "Competition",
            entity_id: id,
            edition_id: Some(&comp.edition_id),
            before: Some(json!({ "heat": dropped.label, "seats": dropped.seats })),
            after: Some(json!({ "movedTo": others.iter().enumerate().map(|(i, h)| json!({ "heat": h.label, "added": targets.iter().filter(|&&t| t == i).count() })).collect::<Vec<_>>() })),
            reason: reason.as_deref(),
            ip: None,
        },
    )
    .await?;
    tx.commit().await?;
    Ok(ok().into_response())
}

// ───────────────────────── confirm-advancement ─────────────────────────

struct HeatSeat {
    round_id: String,
    seat_id: String,
    participation_id: String,
    index_number: String,
    index_seq: i32,
}

async fn confirm_advancement(State(s): State<AppState>, user: AuthUser, Json(body): Json<Value>) -> Result<Response, ApiError> {
    user.require(Action::AdvancementConfirm)?;
    let Some(id) = str_id(&body, "competitionId") else { return Ok(invalid()) };
    let mut tx = s.db.begin().await?;
    let Some(comp) = load_comp(&mut tx, id).await? else { return Ok(not_found()) };
    let (Some("HEATS_FINAL"), Some(per_heat)) = (comp.format.as_deref(), comp.advance_per_heat) else { return Ok(conflict("notHeats")) };

    let rounds = rounds_of(&mut tx, id).await?;
    let heats: Vec<&RoundState> = rounds.iter().filter(|r| r.stage == "HEAT").collect();
    if heats.is_empty() || !heats.iter().all(|h| matches!(h.status.as_str(), "LOCKED" | "PUBLISHED")) {
        return Ok(conflict("heatsNotLocked"));
    }
    let existing = rounds.iter().find(|r| r.stage == "FINAL");
    if existing.is_some_and(|f| f.status != "DRAFT") {
        return Ok(conflict("finalSeated"));
    }

    let rows = sqlx::query(
        r#"SELECT s."roundId", s.id, s."participationId", e."indexNumber", e."indexSeq",
                  rr.average::float8 AS score, s.attendance::text <> 'ABSENT' AS present
           FROM "RoundSeat" s
           JOIN "Participation" p ON p.id = s."participationId" JOIN "Entry" e ON e.id = p."entryId"
           LEFT JOIN "RoundResult" rr ON rr."seatId" = s.id
           WHERE s."roundId" = ANY($1) ORDER BY s."seatNumber""#,
    )
    .bind(heats.iter().map(|h| h.id.clone()).collect::<Vec<_>>())
    .fetch_all(&mut *tx)
    .await?;
    let seats: Vec<(HeatSeat, AdvEntry)> = rows
        .iter()
        .map(|r| {
            let seat = HeatSeat {
                round_id: r.get("roundId"),
                seat_id: r.get("id"),
                participation_id: r.get("participationId"),
                index_number: r.get("indexNumber"),
                index_seq: r.get("indexSeq"),
            };
            let entry = AdvEntry { id: seat.seat_id.clone(), score: r.get("score"), present: r.get("present") };
            (seat, entry)
        })
        .collect();
    let input: Vec<AdvHeat> = heats
        .iter()
        .map(|h| AdvHeat {
            heat: h.id.clone(),
            advance_count: h.advance_count.map(i64::from),
            entries: seats.iter().filter(|(s, _)| s.round_id == h.id).map(|(_, e)| e.clone()).collect(),
        })
        .collect();
    let result = compute_advancement(&input, per_heat.into());
    if result.advancing.is_empty() {
        return Ok(conflict("nobodyAdvances"));
    }
    let advancing_ids: Vec<String> = result.advancing.iter().map(|a| a.id.clone()).collect();
    let mut chosen: Vec<&HeatSeat> = seats.iter().map(|(s, _)| s).filter(|s| advancing_ids.contains(&s.seat_id)).collect();
    chosen.sort_by(|a, b| a.index_seq.cmp(&b.index_seq).then_with(|| a.index_number.cmp(&b.index_number)));

    let final_id = match existing {
        Some(f) => {
            sqlx::query(r#"DELETE FROM "RoundSeat" WHERE "roundId" = $1"#).bind(&f.id).execute(&mut *tx).await?;
            sqlx::query(r#"UPDATE "Round" SET "markSource" = (SELECT "markSource" FROM "Round" WHERE id = $2) WHERE id = $1"#).bind(&f.id).bind(&heats[0].id).execute(&mut *tx).await?;
            f.id.clone()
        }
        None => {
            let fid = new_id();
            let sequence = heats.iter().map(|h| h.sequence).max().unwrap_or(0) + 1;
            sqlx::query(
                r#"INSERT INTO "Round" (id, "competitionId", stage, label, sequence, "markSource")
                   SELECT $1, $2, 'FINAL', 'Final', $3, "markSource" FROM "Round" WHERE id = $4"#,
            )
            .bind(&fid)
            .bind(id)
            .bind(sequence)
            .bind(&heats[0].id)
            .execute(&mut *tx)
            .await?;
            fid
        }
    };
    insert_seats(&mut tx, &final_id, &chosen.iter().map(|c| c.participation_id.clone()).collect::<Vec<_>>()).await?;

    sqlx::query(r#"UPDATE "RoundSeat" SET advanced = (id = ANY($2)) WHERE "roundId" = ANY($1)"#)
        .bind(heats.iter().map(|h| h.id.clone()).collect::<Vec<_>>())
        .bind(&advancing_ids)
        .execute(&mut *tx)
        .await?;

    audit::write(
        &mut tx,
        AuditEntry {
            actor: actor(&user),
            action: if existing.is_some_and(|f| f.seats > 0) { "advancement.redo" } else { "advancement.confirm" },
            entity_type: "Competition",
            entity_id: id,
            edition_id: Some(&comp.edition_id),
            before: existing.filter(|f| f.seats > 0).map(|f| json!({ "finalRoundId": f.id })),
            after: Some(json!({ "finalRoundId": final_id, "advancing": advancing_ids.len(), "ties": result.notices })),
            reason: None,
            ip: None,
        },
    )
    .await?;
    super::timetable::apply_times(&mut tx, &comp.edition_id).await?;
    tx.commit().await?;
    Ok(ok().into_response())
}

// ───────────────────────── reads (any signed-in user, like the pages) ─────────────────────────

async fn counts_matrix(State(s): State<AppState>, user: AuthUser, jar: CookieJar, Query(q): Query<HashMap<String, String>>) -> Result<Response, ApiError> {
    user.require(Action::PlanningManage)?;
    let Some(edition_id) = q.get("editionId").filter(|v| !v.is_empty()) else { return Ok(invalid()) };
    ensure_rounds(&s.db, edition_id, &user).await?;
    Ok(match counts_of(&s.db, edition_id, locale_of(&q, &jar)).await? {
        Some(v) => Json(v).into_response(),
        None => not_found(),
    })
}

/// An event nobody planned is run as one single round, so it is never missing from seating or the timetable.
/// Its competition keeps no `format`, which marks the round as the automatic one.
pub(super) async fn ensure_rounds(db: &sqlx::PgPool, edition_id: &str, user: &AuthUser) -> Result<(), sqlx::Error> {
    if !user.require(Action::PlanningManage).is_ok() {
        return Ok(());
    }
    let missing: Vec<String> = sqlx::query_scalar(
        r#"SELECT c.id FROM "Competition" c JOIN "AgeCategory" a ON a.id = c."ageCategoryId" JOIN "Edition" d ON d.id = a."editionId"
           WHERE d.id = $1 AND d.status::text NOT IN ('RESULTS', 'ARCHIVED')
             AND NOT EXISTS (SELECT 1 FROM "Round" r WHERE r."competitionId" = c.id)
             AND EXISTS (SELECT 1 FROM "Participation" p JOIN "Entry" e ON e.id = p."entryId"
                          WHERE p."competitionId" = c.id AND NOT p.withdrawn AND e.status::text = 'REGISTERED')"#,
    )
    .bind(edition_id)
    .fetch_all(db)
    .await?;
    let mut tx = db.begin().await?;
    for competition in &missing {
        let id = new_id();
        // another request may have just made it: (competitionId, sequence) is unique
        let done = sqlx::query(r#"INSERT INTO "Round" (id, "competitionId", stage, label, sequence) VALUES ($1, $2, 'SINGLE', 'Single', 1) ON CONFLICT DO NOTHING"#)
            .bind(&id)
            .bind(competition)
            .execute(&mut *tx)
            .await?;
        if done.rows_affected() == 1 {
            let after = json!({ "competitionId": competition, "stage": "SINGLE" });
            audit::write(&mut tx, AuditEntry { actor: actor(user), action: "round.auto", entity_type: "Round", entity_id: &id, edition_id: Some(edition_id), before: None, after: Some(after), reason: None, ip: None }).await?;
        }
    }
    // heats need their final booked too: it has no seats until the heat results are confirmed
    let finals: Vec<(String, i32)> = sqlx::query_as(
        r#"SELECT c.id, MAX(r.sequence) + 1 FROM "Competition" c JOIN "AgeCategory" a ON a.id = c."ageCategoryId" JOIN "Edition" d ON d.id = a."editionId"
             JOIN "Round" r ON r."competitionId" = c.id
           WHERE d.id = $1 AND d.status::text NOT IN ('RESULTS', 'ARCHIVED') AND c.format::text = 'HEATS_FINAL'
           GROUP BY c.id HAVING NOT bool_or(r.stage::text = 'FINAL')"#,
    )
    .bind(edition_id)
    .fetch_all(&mut *tx)
    .await?;
    for (competition, sequence) in &finals {
        insert_final(&mut tx, competition, *sequence).await?;
    }
    if !missing.is_empty() || !finals.is_empty() {
        super::timetable::apply_times(&mut tx, edition_id).await?;
    }
    tx.commit().await
}

async fn insert_final(c: &mut PgConnection, competition_id: &str, sequence: i32) -> Result<(), sqlx::Error> {
    sqlx::query(r#"INSERT INTO "Round" (id, "competitionId", stage, label, sequence) VALUES ($1, $2, 'FINAL', 'Final', $3) ON CONFLICT DO NOTHING"#)
        .bind(new_id())
        .bind(competition_id)
        .bind(sequence)
        .execute(c)
        .await?;
    Ok(())
}

/// Participants per category and competition; `None` when the edition does not exist.
pub(super) async fn counts_of(db: &sqlx::PgPool, edition_id: &str, locale: &str) -> Result<Option<Value>, sqlx::Error> {
    let Some(threshold) = sqlx::query_scalar::<_, i32>(r#"SELECT "formatThreshold" FROM "Edition" WHERE id = $1"#)
        .bind(edition_id)
        .fetch_optional(db)
        .await?
    else {
        return Ok(None);
    };
    let rows = sqlx::query(
        r#"SELECT a.id AS cat_id, a.code AS cat_code, a.name AS cat_name, a."nameTa" AS cat_ta,
                  c.id AS comp_id, c.code, c.name, c."nameTa", c.format::text AS format,
                  (SELECT COUNT(*) FROM "Round" r WHERE r."competitionId" = c.id) AS rounds,
                  (SELECT COUNT(*) FROM "Round" r WHERE r."competitionId" = c.id AND r.stage::text = 'HEAT') AS heats,
                  (SELECT COUNT(*) FROM "Participation" p JOIN "Entry" e ON e.id = p."entryId"
                    WHERE p."competitionId" = c.id AND NOT p.withdrawn AND e."editionId" = $1 AND e.status::text = 'REGISTERED') AS n
           FROM "AgeCategory" a LEFT JOIN "Competition" c ON c."ageCategoryId" = a.id
           WHERE a."editionId" = $1 ORDER BY a."sortOrder", a.code, c."sortOrder", c.code"#,
    )
    .bind(edition_id)
    .fetch_all(db)
    .await?;

    let mut columns = Vec::new();
    let mut col_totals: Map<String, Value> = Map::new();
    let mut out: Vec<Value> = Vec::new();
    let (mut grand, mut max) = (0i64, 0i64);
    for r in &rows {
        let cat_id: String = r.get("cat_id");
        if out.last().is_none_or(|x| x["id"] != json!(cat_id)) {
            let name = localized(locale, r.get("cat_name"), r.get("cat_ta"));
            out.push(json!({ "id": cat_id, "code": r.get::<String, _>("cat_code"), "name": name, "cells": {}, "total": 0 }));
        }
        let Some(comp_id) = r.get::<Option<String>, _>("comp_id") else { continue };
        let code: String = r.get("code");
        let count: i64 = r.get("n");
        if !col_totals.contains_key(&code) {
            columns.push(json!({ "code": code, "name": localized(locale, r.get("name"), r.get("nameTa")) }));
        }
        let total = col_totals.get(&code).and_then(Value::as_i64).unwrap_or(0) + count;
        col_totals.insert(code.clone(), json!(total));
        let row = out.last_mut().expect("row pushed above");
        row["total"] = json!(row["total"].as_i64().unwrap_or(0) + count);
        row["cells"][&code] = json!({
            "competitionId": comp_id,
            "count": count,
            "format": r.get::<Option<String>, _>("format"),
            "suggested": if count > i64::from(threshold) { "HEATS_FINAL" } else { "SINGLE" },
            "roundCount": r.get::<i64, _>("rounds"),
            "heatCount": r.get::<i64, _>("heats"),
        });
        grand += count;
        max = max.max(count);
    }
    Ok(Some(json!({ "threshold": threshold, "columns": columns, "rows": out, "colTotals": col_totals, "grandTotal": grand, "max": max })))
}

async fn planner_data(State(s): State<AppState>, user: AuthUser, jar: CookieJar, Query(q): Query<HashMap<String, String>>) -> Result<Response, ApiError> {
    user.require(Action::PlanningManage)?;
    let Some(id) = q.get("competitionId").filter(|v| !v.is_empty()) else { return Ok(invalid()) };
    let locale = locale_of(&q, &jar);
    let Some(c) = sqlx::query(
        r#"SELECT c.id, c.code, c.name, c."nameTa", c.format::text AS format, c."advancePerHeat", c."markingSchemeId",
                  a.id AS cat_id, a.name AS cat_name, a."nameTa" AS cat_ta, a."editionId", e."formatThreshold"
           FROM "Competition" c JOIN "AgeCategory" a ON a.id = c."ageCategoryId" JOIN "Edition" e ON e.id = a."editionId" WHERE c.id = $1"#,
    )
    .bind(id)
    .fetch_optional(&s.db)
    .await?
    else {
        return Ok(not_found());
    };
    let edition_id: String = c.get("editionId");

    let participants: Vec<Value> = sqlx::query(
        r#"SELECT p.id, e."indexNumber", e."indexSeq", e.school, e.grade, pe."personCode", pe."firstName", pe."lastName", pe."firstNameTa", pe."lastNameTa"
           FROM "Participation" p JOIN "Entry" e ON e.id = p."entryId" JOIN "Person" pe ON pe.id = e."personId"
           WHERE p."competitionId" = $1 AND NOT p.withdrawn AND e."editionId" = $2 AND e.status::text = 'REGISTERED'
           ORDER BY e."indexSeq", e."indexNumber""#,
    )
    .bind(id)
    .bind(&edition_id)
    .fetch_all(&s.db)
    .await?
    .iter()
    .map(|r| {
        let name = format!("{} {}", localized(locale, r.get("firstName"), r.get("firstNameTa")), localized(locale, r.get("lastName"), r.get("lastNameTa")));
        json!({ "id": r.get::<String, _>("id"), "indexNumber": r.get::<String, _>("indexNumber"), "indexSeq": r.get::<i32, _>("indexSeq"), "school": r.get::<String, _>("school"), "name": name.trim(),
            "grade": r.get::<String, _>("grade"), "personCode": r.get::<String, _>("personCode") })
    })
    .collect();

    let rounds: Vec<Value> = sqlx::query(
        r#"SELECT r.id, r.stage::text AS stage, r.sequence, r.status::text AS status, r."advanceCount", m.name AS room,
                  ARRAY(SELECT s."participationId" FROM "RoundSeat" s WHERE s."roundId" = r.id ORDER BY s."seatNumber") AS parts
           FROM "Round" r LEFT JOIN "Room" m ON m.id = r."roomId" WHERE r."competitionId" = $1 ORDER BY r.sequence"#,
    )
    .bind(id)
    .fetch_all(&s.db)
    .await?
    .iter()
    .map(|r| {
        let stage: String = r.get("stage");
        let sequence: i32 = r.get("sequence");
        json!({
            "id": r.get::<String, _>("id"), "stage": stage, "label": round_label(locale, &stage, sequence), "sequence": sequence,
            "status": r.get::<String, _>("status"), "advanceCount": r.get::<Option<i32>, _>("advanceCount"),
            "roomName": r.get::<Option<String>, _>("room"), "participationIds": r.get::<Vec<String>, _>("parts"),
        })
    })
    .collect();

    let schemes: Vec<(String, String, Option<String>)> =
        sqlx::query_as(r#"SELECT id, name, "nameTa" FROM "MarkingScheme" WHERE "editionId" = $1 ORDER BY name"#).bind(&edition_id).fetch_all(&s.db).await?;

    Ok(Json(json!({
        "schemeId": c.get::<Option<String>, _>("markingSchemeId"),
        "schemes": schemes.into_iter().map(|(id, name, ta)| json!({ "id": id, "name": localized(locale, name, ta) })).collect::<Vec<_>>(),
        "competition": {
            "id": c.get::<String, _>("id"), "code": c.get::<String, _>("code"),
            "name": localized(locale, c.get("name"), c.get("nameTa")),
            "format": c.get::<Option<String>, _>("format"), "advancePerHeat": c.get::<Option<i32>, _>("advancePerHeat"),
            "category": { "id": c.get::<String, _>("cat_id"), "name": localized(locale, c.get("cat_name"), c.get("cat_ta")) },
            "editionId": edition_id,
        },
        "threshold": c.get::<i32, _>("formatThreshold"),
        "participants": participants,
        "rounds": rounds,
    }))
    .into_response())
}

/// Heat rounds with each seat's average and attendance: the input of the advancement proposal.
async fn heat_blocks(State(s): State<AppState>, user: AuthUser, jar: CookieJar, Query(q): Query<HashMap<String, String>>) -> Result<Response, ApiError> {
    user.require(Action::PlanningManage)?;
    let Some(id) = q.get("competitionId").filter(|v| !v.is_empty()) else { return Ok(invalid()) };
    let locale = locale_of(&q, &jar);
    let rows = sqlx::query(
        r#"SELECT r.id AS round_id, r.sequence, r.status::text AS status, r."advanceCount", s.id AS seat_id, s."participationId",
                  e."indexNumber", e."indexSeq", e.school, pe."firstName", pe."lastName", pe."firstNameTa", pe."lastNameTa",
                  rr.average::float8 AS score, s.attendance::text <> 'ABSENT' AS present
           FROM "Round" r LEFT JOIN "RoundSeat" s ON s."roundId" = r.id
           LEFT JOIN "Participation" p ON p.id = s."participationId" LEFT JOIN "Entry" e ON e.id = p."entryId"
           LEFT JOIN "Person" pe ON pe.id = e."personId" LEFT JOIN "RoundResult" rr ON rr."seatId" = s.id
           WHERE r."competitionId" = $1 AND r.stage::text = 'HEAT' ORDER BY r.sequence, s."seatNumber""#,
    )
    .bind(id)
    .fetch_all(&s.db)
    .await?;
    let mut out: Vec<Value> = Vec::new();
    for r in rows {
        let round: String = r.get("round_id");
        if out.last().is_none_or(|v| v["roundId"] != round.as_str()) {
            let sequence: i32 = r.get("sequence");
            out.push(json!({
                "roundId": round, "label": round_label(locale, "HEAT", sequence), "sequence": sequence,
                "status": r.get::<String, _>("status"), "advanceCount": r.get::<Option<i32>, _>("advanceCount"), "entries": [],
            }));
        }
        let Some(seat) = r.get::<Option<String>, _>("seat_id") else { continue };
        let Some(entries) = out.last_mut().and_then(|v| v["entries"].as_array_mut()) else { continue };
        let name = format!("{} {}", localized(locale, r.get("firstName"), r.get("firstNameTa")), localized(locale, r.get("lastName"), r.get("lastNameTa")));
        entries.push(json!({
            "seatId": seat, "participationId": r.get::<String, _>("participationId"), "indexNumber": r.get::<String, _>("indexNumber"),
            "indexSeq": r.get::<i32, _>("indexSeq"), "school": r.get::<String, _>("school"), "name": name.trim(),
            "score": r.get::<Option<f64>, _>("score"), "present": r.get::<bool, _>("present"),
        }));
    }
    Ok(Json(out).into_response())
}

async fn round_rows(State(s): State<AppState>, user: AuthUser, jar: CookieJar, Query(q): Query<HashMap<String, String>>) -> Result<Response, ApiError> {
    user.require(Action::PlanningManage)?;
    let Some(edition_id) = q.get("editionId").filter(|v| !v.is_empty()) else { return Ok(invalid()) };
    ensure_rounds(&s.db, edition_id, &user).await?;
    let locale = locale_of(&q, &jar);
    let items: Vec<Value> = sqlx::query(
        r#"SELECT r.id, r."competitionId", c.name, c."nameTa", a.name AS cat_name, a."nameTa" AS cat_ta, r.stage::text AS stage, r.sequence,
                  r.status::text AS status, m.name AS room, r."scheduledAt", r."needsReview",
                  (SELECT COUNT(*) FROM "RoundSeat" s WHERE s."roundId" = r.id) AS seats
           FROM "Round" r JOIN "Competition" c ON c.id = r."competitionId" JOIN "AgeCategory" a ON a.id = c."ageCategoryId"
           LEFT JOIN "Room" m ON m.id = r."roomId" WHERE a."editionId" = $1 ORDER BY a."sortOrder", c."sortOrder", r.sequence"#,
    )
    .bind(edition_id)
    .fetch_all(&s.db)
    .await?
    .iter()
    .map(|r| {
        let stage: String = r.get("stage");
        json!({
            "id": r.get::<String, _>("id"), "competitionId": r.get::<String, _>("competitionId"),
            "competitionName": localized(locale, r.get("name"), r.get("nameTa")),
            "categoryName": localized(locale, r.get("cat_name"), r.get("cat_ta")),
            "stage": stage, "label": round_label(locale, &stage, r.get("sequence")), "status": r.get::<String, _>("status"),
            "seatCount": r.get::<i64, _>("seats"), "roomName": r.get::<Option<String>, _>("room"),
            "scheduledAt": r.get::<Option<NaiveDateTime>, _>("scheduledAt").map(iso), "needsReview": r.get::<bool, _>("needsReview"),
        })
    })
    .collect();
    let total = items.len();
    Ok(Json(json!({ "items": items, "total": total })).into_response())
}
