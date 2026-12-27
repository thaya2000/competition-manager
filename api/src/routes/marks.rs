//! Staff mark entry: src/server/actions/marks.ts + queries/marks.ts.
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
    marking::{Criterion, recompute_round, round_criteria, seats_of, sheet_grid},
    planning::{actor, iso, locale_of, localized, not_found, round_label},
};
use crate::{
    audit::{self, AuditEntry},
    auth::{permissions::Action, session::AuthUser},
    domain::scoring::{TOTAL, judge_total, sheet_completeness, validate_mark},
    error::ApiError,
    http::{new_id, ok},
};

pub fn routes() -> Router<AppState> {
    csrf_guarded(
        Router::new()
            .route("/api/marks/save-mark", post(save_mark))
            .route("/api/marks/save-final", post(save_final))
            .route("/api/marks/set-attendance", post(set_attendance))
            .route("/api/marks/submit-sheet", post(submit_sheet))
            .route("/api/marks/lock-round", post(lock_round))
            .route("/api/marks/unlock-sheet", post(unlock_sheet))
            .route("/api/marks/switch-round-to-paper", post(switch_to_paper))
            .route("/api/marks/list-markable-rounds", get(markable_rounds))
            .route("/api/marks/get-sheet-data", get(sheet_data)),
    )
}

/// `{ ok:false, error:KEY, detail? }` with the keys the mark grid already translates.
fn fail(key: &str, detail: Option<String>) -> Response {
    let status = match key {
        "NOT_FOUND" => StatusCode::NOT_FOUND,
        "INVALID" | "NOT_A_NUMBER" | "NEGATIVE" | "ABOVE_MAX" | "NOT_MULTIPLE_OF_STEP" | "REASON_REQUIRED" => StatusCode::UNPROCESSABLE_ENTITY,
        _ => StatusCode::CONFLICT,
    };
    let mut body = json!({ "ok": false, "error": key });
    if let Some(d) = detail {
        body["detail"] = json!(d);
    }
    (status, Json(body)).into_response()
}

/// zod `z.string().min(1).max(40)`
fn id_of<'a>(b: &'a Value, key: &str) -> Option<&'a str> {
    b.get(key).and_then(Value::as_str).filter(|s| !s.is_empty() && s.len() <= 40)
}

/// Trimmed string up to 500; `Err` when present but not acceptable.
fn reason_of(b: &Value) -> Result<String, ()> {
    match b.get("reason") {
        None => Ok(String::new()),
        Some(Value::String(s)) if s.trim().encode_utf16().count() <= 500 => Ok(s.trim().to_string()),
        _ => Err(()),
    }
}

struct Round {
    status: String,
    source: String,
    needs_review: bool,
    approved: bool,
    competition_id: String,
    edition_id: String,
}

impl Round {
    fn open(&self) -> bool {
        matches!(self.status.as_str(), "SEATED" | "MARKING")
    }
}

/// Locks the round row so sheet changes on one round are serialised.
async fn load_round(c: &mut PgConnection, id: &str) -> Result<Option<Round>, sqlx::Error> {
    let row = sqlx::query(
        r#"SELECT r.status::text AS status, r."markSource"::text AS source, r."needsReview", r."approvedAt" IS NOT NULL AS approved,
                  r."competitionId", a."editionId"
           FROM "Round" r JOIN "Competition" c ON c.id = r."competitionId" JOIN "AgeCategory" a ON a.id = c."ageCategoryId"
           WHERE r.id = $1 FOR UPDATE OF r"#,
    )
    .bind(id)
    .fetch_optional(c)
    .await?;
    Ok(row.map(|r| Round {
        status: r.get("status"),
        source: r.get("source"),
        needs_review: r.get("needsReview"),
        approved: r.get("approved"),
        competition_id: r.get("competitionId"),
        edition_id: r.get("editionId"),
    }))
}

async fn log(
    c: &mut PgConnection,
    user: &AuthUser,
    edition: &str,
    action: &str,
    entity: (&str, &str),
    before: Value,
    after: Value,
    reason: Option<&str>,
) -> Result<(), sqlx::Error> {
    audit::write(
        c,
        AuditEntry { actor: actor(user), action, entity_type: entity.0, entity_id: entity.1, edition_id: Some(edition), before: Some(before), after: Some(after), reason, ip: None },
    )
    .await
}

/// (id, status) of one judge's sheet.
async fn sheet_of(c: &mut PgConnection, round_id: &str, judge_id: &str) -> Result<Option<(String, String)>, sqlx::Error> {
    sqlx::query_as(r#"SELECT id, status::text FROM "MarkSheet" WHERE "roundId" = $1 AND "judgeId" = $2"#)
        .bind(round_id)
        .bind(judge_id)
        .fetch_optional(c)
        .await
}

/// (assigned judges, how many of them have submitted, total submitted sheets)
async fn progress(c: &mut PgConnection, round_id: &str) -> Result<(i64, i64, i64), sqlx::Error> {
    sqlx::query_as(
        r#"SELECT (SELECT COUNT(*) FROM "JudgeAssignment" WHERE "roundId" = $1),
                  (SELECT COUNT(*) FROM "JudgeAssignment" a WHERE a."roundId" = $1 AND EXISTS
                     (SELECT 1 FROM "MarkSheet" s WHERE s."roundId" = $1 AND s."judgeId" = a."judgeId" AND s.status::text = 'SUBMITTED')),
                  (SELECT COUNT(*) FROM "MarkSheet" WHERE "roundId" = $1 AND status::text = 'SUBMITTED')"#,
    )
    .bind(round_id)
    .fetch_one(c)
    .await
}

async fn set_round_status(c: &mut PgConnection, round_id: &str, status: &str) -> Result<(), sqlx::Error> {
    sqlx::query(r#"UPDATE "Round" SET status = $2::"RoundStatus" WHERE id = $1"#).bind(round_id).bind(status).execute(c).await?;
    Ok(())
}

async fn save_mark(State(s): State<AppState>, user: AuthUser, Json(b): Json<Value>) -> Result<Response, ApiError> {
    let value = match b.get("value") {
        Some(Value::Null) => Some(None),
        Some(v) => v.as_f64().map(Some),
        None => None,
    };
    let (Some(round_id), Some(judge_id), Some(seat_id), Some(criterion_id), Some(value)) =
        (id_of(&b, "roundId"), id_of(&b, "judgeId"), id_of(&b, "seatId"), id_of(&b, "criterionId"), value)
    else {
        return Ok(fail("INVALID", None));
    };
    user.require(Action::MarksEnter)?;
    let mut tx = s.db.begin().await?;
    let Some(round) = load_round(&mut tx, round_id).await? else { return Ok(fail("NOT_FOUND", None)) };
    if round.source == "DIGITAL" {
        return Ok(fail("DIGITAL_ROUND", None));
    }
    if !round.open() {
        return Ok(fail("ROUND_CLOSED", None));
    }
    let assigned: Option<i32> = sqlx::query_scalar(r#"SELECT slot FROM "JudgeAssignment" WHERE "judgeId" = $1 AND "roundId" = $2"#)
        .bind(judge_id)
        .bind(round_id)
        .fetch_optional(&mut *tx)
        .await?;
    if assigned.is_none() {
        return Ok(fail("NOT_ASSIGNED", None));
    }
    let Some((_, attendance)) = seats_of(&mut tx, round_id).await?.into_iter().find(|x| x.0 == seat_id) else { return Ok(fail("NOT_FOUND", None)) };
    if attendance == "ABSENT" {
        return Ok(fail("ABSENT", None));
    }
    let criteria = round_criteria(&mut tx, round_id).await?;
    let limit = if criterion_id == TOTAL { whole(&criteria) } else { criteria.iter().find(|c| c.id == criterion_id).map(|c| (c.max, c.step)) };
    let Some((max, step)) = limit else { return Ok(fail("NOT_FOUND", None)) };
    if let Some(v) = value {
        let check = validate_mark(v, max, step);
        if !check.ok {
            let key = check.error.and_then(|e| serde_json::to_value(e).ok()).and_then(|v| v.as_str().map(String::from)).unwrap_or_else(|| "INVALID".into());
            return Ok(fail(&key, Some(max.to_string())));
        }
    }

    let sheet_id = match sheet_of(&mut tx, round_id, judge_id).await? {
        Some((_, status)) if status == "SUBMITTED" => return Ok(fail("SHEET_LOCKED", None)),
        Some((id, _)) => id,
        None => {
            let id = new_id();
            sqlx::query(r#"INSERT INTO "MarkSheet" (id, "roundId", "judgeId", source) VALUES ($1, $2, $3, 'PAPER')"#)
                .bind(&id)
                .bind(round_id)
                .bind(judge_id)
                .execute(&mut *tx)
                .await?;
            id
        }
    };

    let before: Option<f64> = sqlx::query_scalar(r#"SELECT value::float8 FROM "Mark" WHERE "sheetId" = $1 AND "seatId" = $2 AND COALESCE("criterionId", 'TOTAL') = $3"#)
        .bind(&sheet_id)
        .bind(seat_id)
        .bind(criterion_id)
        .fetch_optional(&mut *tx)
        .await?;
    write_mark(&mut tx, &sheet_id, seat_id, criterion_id, value).await?;

    if round.status == "SEATED" {
        set_round_status(&mut tx, round_id, "MARKING").await?;
    }
    if value.is_some() && attendance == "UNKNOWN" {
        sqlx::query(r#"UPDATE "RoundSeat" SET attendance = 'PRESENT' WHERE id = $1"#).bind(seat_id).execute(&mut *tx).await?;
    }

    // Edits after an admin unlock must be traceable; first-time entry is not audited per cell.
    if before != value {
        let unlocked: Option<String> =
            sqlx::query_scalar(r#"SELECT id FROM "AuditLog" WHERE "entityType" = 'MarkSheet' AND "entityId" = $1 AND action = 'marksheet.unlock' LIMIT 1"#)
                .bind(&sheet_id)
                .fetch_optional(&mut *tx)
                .await?;
        if unlocked.is_some() {
            let cell = |v: Option<f64>| json!({ "seatId": seat_id, "criterionId": criterion_id, "value": v });
            log(&mut tx, &user, &round.edition_id, "mark.update", ("MarkSheet", &sheet_id), cell(before), cell(value), None).await?;
        }
    }

    let row: Vec<f64> = sqlx::query_scalar(r#"SELECT value::float8 FROM "Mark" WHERE "sheetId" = $1 AND "seatId" = $2"#)
        .bind(&sheet_id)
        .bind(seat_id)
        .fetch_all(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(Json(json!({ "ok": true, "total": judge_total(&row) })).into_response())
}

/// Highest total and finest step the scheme allows; None without a scheme.
fn whole(criteria: &[Criterion]) -> Option<(f64, f64)> {
    let step = criteria.iter().map(|c| c.step).reduce(f64::min)?;
    Some((criteria.iter().map(|c| c.max).sum(), step))
}

/// One mark for all judges together, typed straight from the chief judge's paper.
async fn save_final(State(s): State<AppState>, user: AuthUser, Json(b): Json<Value>) -> Result<Response, ApiError> {
    let value = match b.get("value") {
        Some(Value::Null) => Some(None),
        Some(v) => v.as_f64().map(Some),
        None => None,
    };
    let (Some(round_id), Some(seat_id), Some(value)) = (id_of(&b, "roundId"), id_of(&b, "seatId"), value) else { return Ok(fail("INVALID", None)) };
    user.require(Action::MarksEnter)?;
    let mut tx = s.db.begin().await?;
    let Some(round) = load_round(&mut tx, round_id).await? else { return Ok(fail("NOT_FOUND", None)) };
    if round.source == "DIGITAL" {
        return Ok(fail("DIGITAL_ROUND", None));
    }
    if !round.open() {
        return Ok(fail("ROUND_CLOSED", None));
    }
    let Some((_, attendance)) = seats_of(&mut tx, round_id).await?.into_iter().find(|x| x.0 == seat_id) else { return Ok(fail("NOT_FOUND", None)) };
    if attendance == "ABSENT" {
        return Ok(fail("ABSENT", None));
    }
    let Some((max, step)) = whole(&round_criteria(&mut tx, round_id).await?) else { return Ok(fail("NO_SCHEME", None)) };
    if let Some(v) = value {
        let check = validate_mark(v, max, step);
        if !check.ok {
            let key = check.error.and_then(|e| serde_json::to_value(e).ok()).and_then(|v| v.as_str().map(String::from)).unwrap_or_else(|| "INVALID".into());
            return Ok(fail(&key, Some(max.to_string())));
        }
    }
    let before: Option<f64> = sqlx::query_scalar(r#"SELECT "finalMark"::float8 FROM "RoundSeat" WHERE id = $1"#).bind(seat_id).fetch_one(&mut *tx).await?;
    sqlx::query(r#"UPDATE "RoundSeat" SET "finalMark" = $2::float8::numeric, attendance = CASE WHEN $2::float8 IS NOT NULL AND attendance::text = 'UNKNOWN' THEN 'PRESENT'::"Attendance" ELSE attendance END WHERE id = $1"#)
        .bind(seat_id)
        .bind(value)
        .execute(&mut *tx)
        .await?;
    if round.status == "SEATED" {
        set_round_status(&mut tx, round_id, "MARKING").await?;
    }
    if before != value {
        log(&mut tx, &user, &round.edition_id, "roundSeat.finalMark", ("RoundSeat", seat_id), json!({ "finalMark": before }), json!({ "finalMark": value }), None).await?;
    }
    tx.commit().await?;
    Ok(ok().into_response())
}

/// `None` clears the cell.
pub(super) async fn write_mark(c: &mut PgConnection, sheet_id: &str, seat_id: &str, criterion_id: &str, value: Option<f64>) -> Result<(), sqlx::Error> {
    let total = criterion_id == TOTAL;
    // a typed total and the criterion marks never stand side by side
    if value.is_some() {
        sqlx::query(r#"DELETE FROM "Mark" WHERE "sheetId" = $1 AND "seatId" = $2 AND ($3 OR "criterionId" IS NULL)"#)
            .bind(sheet_id)
            .bind(seat_id)
            .bind(total)
            .execute(&mut *c)
            .await?;
    }
    match value {
        None => {
            sqlx::query(r#"DELETE FROM "Mark" WHERE "sheetId" = $1 AND "seatId" = $2 AND COALESCE("criterionId", 'TOTAL') = $3"#)
                .bind(sheet_id)
                .bind(seat_id)
                .bind(criterion_id)
                .execute(c)
                .await?;
        }
        Some(v) => {
            sqlx::query(
                r#"INSERT INTO "Mark" (id, "sheetId", "seatId", "criterionId", value, "updatedAt") VALUES ($1, $2, $3, $4, $5::float8::numeric, $6)
                   ON CONFLICT ("sheetId", "seatId", "criterionId") DO UPDATE SET value = $5::float8::numeric, "updatedAt" = $6"#,
            )
            .bind(new_id())
            .bind(sheet_id)
            .bind(seat_id)
            .bind((!total).then_some(criterion_id))
            .bind(v)
            .bind(Utc::now().naive_utc())
            .execute(c)
            .await?;
        }
    }
    Ok(())
}

async fn set_attendance(State(s): State<AppState>, user: AuthUser, Json(b): Json<Value>) -> Result<Response, ApiError> {
    let attendance = b.get("attendance").and_then(Value::as_str).filter(|v| matches!(*v, "PRESENT" | "ABSENT" | "UNKNOWN"));
    let (Some(round_id), Some(seat_id), Some(attendance)) = (id_of(&b, "roundId"), id_of(&b, "seatId"), attendance) else { return Ok(fail("INVALID", None)) };
    user.require(Action::MarksEnter)?;
    let mut tx = s.db.begin().await?;
    let Some(round) = load_round(&mut tx, round_id).await? else { return Ok(fail("NOT_FOUND", None)) };
    if !round.open() {
        return Ok(fail("ROUND_CLOSED", None));
    }
    // Attendance is per seat, shared by every judge, so it freezes once any sheet is submitted.
    if progress(&mut tx, round_id).await?.2 > 0 {
        return Ok(fail("SHEET_LOCKED", None));
    }
    let Some((_, before)) = seats_of(&mut tx, round_id).await?.into_iter().find(|x| x.0 == seat_id) else { return Ok(fail("NOT_FOUND", None)) };
    if before == attendance {
        return Ok(ok().into_response());
    }
    if attendance == "ABSENT" {
        sqlx::query(r#"DELETE FROM "Mark" WHERE "seatId" = $1 AND "sheetId" IN (SELECT id FROM "MarkSheet" WHERE "roundId" = $2)"#)
            .bind(seat_id)
            .bind(round_id)
            .execute(&mut *tx)
            .await?;
    }
    sqlx::query(r#"UPDATE "RoundSeat" SET attendance = $2::"Attendance", "finalMark" = CASE WHEN $2 = 'ABSENT' THEN NULL ELSE "finalMark" END WHERE id = $1"#).bind(seat_id).bind(attendance).execute(&mut *tx).await?;
    if round.status == "SEATED" {
        set_round_status(&mut tx, round_id, "MARKING").await?;
    }
    log(&mut tx, &user, &round.edition_id, "roundSeat.attendance", ("RoundSeat", seat_id), json!({ "attendance": before }), json!({ "attendance": attendance }), None).await?;
    tx.commit().await?;
    Ok(ok().into_response())
}

async fn submit_sheet(State(s): State<AppState>, user: AuthUser, Json(b): Json<Value>) -> Result<Response, ApiError> {
    let (Some(round_id), Some(judge_id)) = (id_of(&b, "roundId"), id_of(&b, "judgeId")) else { return Ok(fail("INVALID", None)) };
    user.require(Action::MarksheetSubmit)?;
    let mut tx = s.db.begin().await?;
    let Some(round) = load_round(&mut tx, round_id).await? else { return Ok(fail("NOT_FOUND", None)) };
    if round.source == "DIGITAL" {
        return Ok(fail("DIGITAL_ROUND", None));
    }
    if !round.open() {
        return Ok(fail("ROUND_CLOSED", None));
    }
    let Some((sheet_id, status)) = sheet_of(&mut tx, round_id, judge_id).await? else { return Ok(fail("INCOMPLETE", None)) };
    if status == "SUBMITTED" {
        return Ok(fail("SHEET_LOCKED", None));
    }
    let criteria: Vec<String> = round_criteria(&mut tx, round_id).await?.into_iter().map(|c| c.id).collect();
    if criteria.is_empty() {
        return Ok(fail("NO_SCHEME", None));
    }
    let seats = seats_of(&mut tx, round_id).await?;
    let undecided = seats.iter().filter(|x| x.1 == "UNKNOWN").count();
    if undecided > 0 {
        return Ok(fail("ATTENDANCE_UNSET", Some(undecided.to_string())));
    }
    let present: Vec<String> = seats.into_iter().filter(|x| x.1 == "PRESENT").map(|x| x.0).collect();
    if present.is_empty() {
        return Ok(fail("NO_PRESENT", None));
    }
    let check = sheet_completeness(&present, &criteria, &sheet_grid(&mut tx, &sheet_id).await?);
    if !check.complete {
        return Ok(fail("INCOMPLETE", Some(check.missing.len().to_string())));
    }
    sqlx::query(r#"UPDATE "MarkSheet" SET status = 'SUBMITTED', "submittedAt" = $2, "submittedByUserId" = $3, "submittedByJudge" = false WHERE id = $1"#)
        .bind(&sheet_id)
        .bind(Utc::now().naive_utc())
        .bind(&user.id)
        .execute(&mut *tx)
        .await?;
    log(&mut tx, &user, &round.edition_id, "marksheet.submit", ("MarkSheet", &sheet_id), json!({ "status": status }), json!({ "status": "SUBMITTED" }), None).await?;
    recompute_round(&mut tx, round_id).await?;

    let (assigned, done, _) = progress(&mut tx, round_id).await?;
    let all_in = assigned > 0 && done == assigned;
    if all_in {
        sqlx::query(r#"UPDATE "Round" SET status = 'LOCKED', "lockReason" = NULL WHERE id = $1"#).bind(round_id).execute(&mut *tx).await?;
        log(&mut tx, &user, &round.edition_id, "round.lock", ("Round", round_id), json!({ "status": round.status }), json!({ "status": "LOCKED" }), Some("All assigned judges submitted")).await?;
    }
    tx.commit().await?;
    Ok(Json(json!({ "ok": true, "roundLocked": all_in })).into_response())
}

async fn lock_round(State(s): State<AppState>, user: AuthUser, Json(b): Json<Value>) -> Result<Response, ApiError> {
    let (Some(round_id), Ok(reason)) = (id_of(&b, "roundId"), reason_of(&b)) else { return Ok(fail("INVALID", None)) };
    user.require(Action::PlanningManage)?;
    let mut tx = s.db.begin().await?;
    let Some(round) = load_round(&mut tx, round_id).await? else { return Ok(fail("NOT_FOUND", None)) };
    if !round.open() {
        return Ok(fail("ROUND_CLOSED", None));
    }
    let (assigned, done, submitted) = progress(&mut tx, round_id).await?;
    // (final marks typed, attendance not set, present without a final mark)
    let (finals, unset, open): (i64, i64, i64) = sqlx::query_as(
        r#"SELECT COUNT("finalMark"), COUNT(*) FILTER (WHERE attendance::text = 'UNKNOWN'),
                  COUNT(*) FILTER (WHERE attendance::text = 'PRESENT' AND "finalMark" IS NULL)
           FROM "RoundSeat" WHERE "roundId" = $1"#,
    )
    .bind(round_id)
    .fetch_one(&mut *tx)
    .await?;
    let all_final = finals > 0 && unset == 0 && open == 0;
    if submitted == 0 && !all_final {
        return Ok(match (finals, unset) {
            (0, _) => fail("NO_SUBMITTED", None),
            (_, 0) => fail("INCOMPLETE", Some(open.to_string())),
            _ => fail("ATTENDANCE_UNSET", Some(unset.to_string())),
        });
    }
    let missing = if all_final { 0 } else { assigned - done };
    if missing > 0 && reason.is_empty() {
        return Ok(fail("REASON_REQUIRED", Some(missing.to_string())));
    }
    sqlx::query(r#"UPDATE "Round" SET status = 'LOCKED', "lockReason" = $2 WHERE id = $1"#)
        .bind(round_id)
        .bind((missing > 0).then_some(&reason))
        .execute(&mut *tx)
        .await?;
    recompute_round(&mut tx, round_id).await?;
    let why = Some(reason.as_str()).filter(|r| !r.is_empty());
    log(&mut tx, &user, &round.edition_id, "round.lock", ("Round", round_id), json!({ "status": round.status }), json!({ "status": "LOCKED", "missingJudges": missing }), why).await?;
    tx.commit().await?;
    Ok(ok().into_response())
}

async fn unlock_sheet(State(s): State<AppState>, user: AuthUser, Json(b): Json<Value>) -> Result<Response, ApiError> {
    let reason = reason_of(&b).ok().filter(|r| r.encode_utf16().count() >= 3);
    let (Some(round_id), Some(judge_id), Some(reason)) = (id_of(&b, "roundId"), id_of(&b, "judgeId"), reason) else { return Ok(fail("INVALID", None)) };
    user.require(Action::MarksheetUnlock)?;
    let mut tx = s.db.begin().await?;
    let Some(round) = load_round(&mut tx, round_id).await? else { return Ok(fail("NOT_FOUND", None)) };
    // "FINAL" reopens a round that was locked on final marks, where no sheet was submitted
    let sheet_id = if judge_id == "FINAL" {
        if round.open() || progress(&mut tx, round_id).await?.2 > 0 {
            return Ok(fail("NOT_SUBMITTED", None));
        }
        None
    } else {
        let Some((id, _)) = sheet_of(&mut tx, round_id, judge_id).await?.filter(|x| x.1 == "SUBMITTED") else { return Ok(fail("NOT_SUBMITTED", None)) };
        Some(id)
    };
    let advanced: i64 = sqlx::query_scalar(r#"SELECT COUNT(*) FROM "RoundSeat" WHERE "roundId" = $1 AND advanced"#).bind(round_id).fetch_one(&mut *tx).await?;
    let downstream = round.approved || advanced > 0;

    if let Some(id) = &sheet_id {
        sqlx::query(r#"UPDATE "MarkSheet" SET status = 'DRAFT', "submittedAt" = NULL, "submittedByUserId" = NULL WHERE id = $1"#).bind(id).execute(&mut *tx).await?;
    }
    sqlx::query(r#"UPDATE "Round" SET status = 'MARKING', "lockReason" = 'Sheet unlocked by admin', "needsReview" = "needsReview" OR $2 WHERE id = $1"#)
        .bind(round_id)
        .bind(downstream)
        .execute(&mut *tx)
        .await?;
    if advanced > 0 {
        // The final seated from this heat must be re-reviewed too.
        sqlx::query(
            r#"UPDATE "Round" r SET "needsReview" = true WHERE r."competitionId" = $1 AND r.stage::text = 'FINAL'
               AND EXISTS (SELECT 1 FROM "RoundSeat" s WHERE s."roundId" = r.id)"#,
        )
        .bind(&round.competition_id)
        .execute(&mut *tx)
        .await?;
    }
    recompute_round(&mut tx, round_id).await?;
    log(
        &mut tx,
        &user,
        &round.edition_id,
        "marksheet.unlock",
        match &sheet_id { Some(id) => ("MarkSheet", id.as_str()), None => ("Round", round_id) },
        json!({ "status": "SUBMITTED", "roundStatus": round.status, "needsReview": round.needs_review }),
        json!({ "status": "DRAFT", "roundStatus": "MARKING", "needsReview": downstream || round.needs_review }),
        Some(&reason),
    )
    .await?;
    tx.commit().await?;
    Ok(Json(json!({ "ok": true, "downstream": downstream })).into_response())
}

async fn switch_to_paper(State(s): State<AppState>, user: AuthUser, Json(b): Json<Value>) -> Result<Response, ApiError> {
    let reason = reason_of(&b).ok().filter(|r| r.encode_utf16().count() >= 3);
    let (Some(round_id), Some(reason)) = (id_of(&b, "roundId"), reason) else { return Ok(fail("INVALID", None)) };
    user.require(Action::PlanningManage)?;
    let mut tx = s.db.begin().await?;
    let Some(round) = load_round(&mut tx, round_id).await? else { return Ok(fail("NOT_FOUND", None)) };
    if round.source == "PAPER" {
        return Ok(ok().into_response());
    }
    if progress(&mut tx, round_id).await?.2 > 0 {
        return Ok(fail("SHEET_LOCKED", None));
    }
    sqlx::query(r#"UPDATE "Round" SET "markSource" = 'PAPER' WHERE id = $1"#).bind(round_id).execute(&mut *tx).await?;
    sqlx::query(r#"UPDATE "MarkSheet" SET source = 'PAPER' WHERE "roundId" = $1"#).bind(round_id).execute(&mut *tx).await?;
    log(&mut tx, &user, &round.edition_id, "round.markSource", ("Round", round_id), json!({ "markSource": round.source }), json!({ "markSource": "PAPER" }), Some(&reason)).await?;
    tx.commit().await?;
    Ok(ok().into_response())
}

// ───────────────────────── reads (any signed-in user, like the pages) ─────────────────────────

async fn markable_rounds(State(s): State<AppState>, _user: AuthUser, jar: CookieJar, Query(q): Query<HashMap<String, String>>) -> Result<Response, ApiError> {
    let Some(edition) = q.get("editionId").filter(|v| !v.is_empty()) else { return Ok(fail("INVALID", None)) };
    let locale = locale_of(&q, &jar);
    let items: Vec<Value> = sqlx::query(
        r#"SELECT r.id, r.stage::text AS stage, r.sequence, r.status::text AS status, r."markSource"::text AS source,
                  c.name, c."nameTa", c."sortOrder" AS comp_sort, a.name AS cat_name, a."nameTa" AS cat_ta, a."sortOrder" AS cat_sort, m.name AS room,
                  (SELECT COUNT(*) FROM "RoundSeat" x WHERE x."roundId" = r.id) AS seats,
                  (SELECT COUNT(*) FROM "JudgeAssignment" x WHERE x."roundId" = r.id) AS judges,
                  (SELECT COUNT(*) FROM "MarkSheet" x WHERE x."roundId" = r.id AND x.status::text = 'SUBMITTED') AS submitted
           FROM "Round" r JOIN "Competition" c ON c.id = r."competitionId" JOIN "AgeCategory" a ON a.id = c."ageCategoryId"
           LEFT JOIN "Room" m ON m.id = r."roomId"
           WHERE a."editionId" = $1 AND r.status::text <> 'DRAFT' ORDER BY a."sortOrder", c."sortOrder", r.sequence"#,
    )
    .bind(edition)
    .fetch_all(&s.db)
    .await?
    .iter()
    .map(|r| {
        let stage: String = r.get("stage");
        let sequence: i32 = r.get("sequence");
        json!({
            "id": r.get::<String, _>("id"), "label": round_label(locale, &stage, sequence), "stage": stage, "status": r.get::<String, _>("status"),
            "markSource": r.get::<String, _>("source"), "competition": localized(locale, r.get("name"), r.get("nameTa")),
            "category": localized(locale, r.get("cat_name"), r.get("cat_ta")), "categorySort": r.get::<i32, _>("cat_sort"),
            "competitionSort": r.get::<i32, _>("comp_sort"), "sequence": sequence, "seats": r.get::<i64, _>("seats"),
            "judges": r.get::<i64, _>("judges"), "submitted": r.get::<i64, _>("submitted"), "roomName": r.get::<Option<String>, _>("room"),
        })
    })
    .collect();
    let total = items.len();
    Ok(Json(json!({ "items": items, "total": total })).into_response())
}

async fn sheet_data(State(s): State<AppState>, _user: AuthUser, jar: CookieJar, Query(q): Query<HashMap<String, String>>) -> Result<Response, ApiError> {
    let Some(round_id) = q.get("roundId").filter(|v| !v.is_empty()) else { return Ok(fail("INVALID", None)) };
    let slot: Option<i32> = q.get("slot").and_then(|v| v.parse().ok());
    let locale = locale_of(&q, &jar);
    let mut c = s.db.acquire().await?;
    let Some(r) = sqlx::query(
        r#"SELECT r.stage::text AS stage, r.sequence, r.status::text AS status, r."markSource"::text AS source, r."lockReason", r."approvedAt" IS NOT NULL AS approved,
                  k.name, k."nameTa", a.name AS cat_name, a."nameTa" AS cat_ta
           FROM "Round" r JOIN "Competition" k ON k.id = r."competitionId" JOIN "AgeCategory" a ON a.id = k."ageCategoryId" WHERE r.id = $1"#,
    )
    .bind(round_id)
    .fetch_optional(&mut *c)
    .await?
    else {
        return Ok(not_found());
    };
    let judges: Vec<(i32, String, String, bool)> = sqlx::query_as(
        r#"SELECT x.slot, x."judgeId", j.name, EXISTS (SELECT 1 FROM "MarkSheet" s WHERE s."roundId" = x."roundId" AND s."judgeId" = x."judgeId" AND s.status::text = 'SUBMITTED')
           FROM "JudgeAssignment" x JOIN "Judge" j ON j.id = x."judgeId" WHERE x."roundId" = $1 ORDER BY x.slot"#,
    )
    .bind(round_id)
    .fetch_all(&mut *c)
    .await?;
    let judge_id = judges.iter().find(|j| Some(j.0) == slot).map(|j| j.1.clone());
    let sheet: Option<(String, String, Option<NaiveDateTime>)> = match &judge_id {
        Some(j) => sqlx::query_as(r#"SELECT id, status::text, "submittedAt" FROM "MarkSheet" WHERE "roundId" = $1 AND "judgeId" = $2"#)
            .bind(round_id)
            .bind(j)
            .fetch_optional(&mut *c)
            .await?,
        None => None,
    };
    let finals: HashMap<String, f64> = sqlx::query_as(r#"SELECT id, "finalMark"::float8 FROM "RoundSeat" WHERE "roundId" = $1 AND "finalMark" IS NOT NULL"#)
        .bind(round_id)
        .fetch_all(&mut *c)
        .await?
        .into_iter()
        .collect();
    let grid = match &sheet {
        Some(x) => sheet_grid(&mut c, &x.0).await?,
        None => HashMap::new(),
    };
    let submitted: i64 = progress(&mut c, round_id).await?.2;
    let criteria: Vec<Value> = round_criteria(&mut c, round_id)
        .await?
        .into_iter()
        .map(|k| json!({ "id": k.id, "name": localized(locale, k.name, k.name_ta), "max": k.max, "step": k.step }))
        .collect();
    let seats = sqlx::query(
        r#"SELECT s.id, s."seatNumber", s.attendance::text AS attendance, s.advanced, e."indexNumber", e.school,
                  p."firstName", p."lastName", p."firstNameTa", p."lastNameTa"
           FROM "RoundSeat" s JOIN "Participation" x ON x.id = s."participationId" JOIN "Entry" e ON e.id = x."entryId"
           JOIN "Person" p ON p.id = e."personId" WHERE s."roundId" = $1 ORDER BY s."seatNumber""#,
    )
    .bind(round_id)
    .fetch_all(&mut *c)
    .await?;
    let rows: Vec<Value> = seats
        .iter()
        .map(|x| {
            let id: String = x.get("id");
            let name = format!("{} {}", localized(locale, x.get("firstName"), x.get("firstNameTa")), localized(locale, x.get("lastName"), x.get("lastNameTa")));
            json!({
                "seatId": id, "seatNumber": x.get::<i32, _>("seatNumber"), "indexNumber": x.get::<String, _>("indexNumber"), "name": name.trim(),
                "school": x.get::<String, _>("school"), "attendance": x.get::<String, _>("attendance"), "marks": grid.get(&id).cloned().unwrap_or_default(), "finalMark": finals.get(&id),
            })
        })
        .collect();
    let stage: String = r.get("stage");
    Ok(Json(json!({
        "round": {
            "id": round_id, "label": round_label(locale, &stage, r.get("sequence")), "stage": stage, "status": r.get::<String, _>("status"),
            "markSource": r.get::<String, _>("source"), "competition": localized(locale, r.get("name"), r.get("nameTa")),
            "category": localized(locale, r.get("cat_name"), r.get("cat_ta")), "lockReason": r.get::<Option<String>, _>("lockReason"),
            "approved": r.get::<bool, _>("approved"), "hasAdvancement": seats.iter().any(|x| x.get::<bool, _>("advanced")),
        },
        "slots": judges.iter().map(|j| json!({ "slot": j.0, "judgeId": j.1, "judgeName": j.2, "submitted": j.3 })).collect::<Vec<_>>(),
        "judgeId": judge_id,
        "sheet": sheet.map(|x| json!({ "status": x.1, "submittedAt": x.2.map(iso) })),
        "criteria": criteria,
        "rows": rows,
        "roundSubmitted": submitted,
        "roundAssigned": judges.len(),
    }))
    .into_response())
}
