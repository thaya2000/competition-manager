//! Judge phone app: src/server/actions/judge.ts + queries/judge.ts. Sign-in lives in judge_auth.rs.
//! No CSRF header: the judge cookie is SameSite=Lax and the bodies must be JSON.
use std::collections::{HashMap, HashSet};

use axum::{
    Json, Router,
    extract::{Query, State},
    http::StatusCode,
    response::{IntoResponse, Response},
    routing::{get, post},
};
use axum_extra::extract::cookie::CookieJar;
use chrono::{NaiveDateTime, Utc};
use serde_json::{Map, Value, json};
use sqlx::{PgConnection, Row};

use super::{
    AppState,
    marking::{recompute_round, round_criteria, seats_of, sheet_grid},
    marks::write_mark,
    planning::{iso, key_err, locale_of, localized, round_label},
};
use crate::{
    audit::{self, Actor, AuditEntry},
    domain::scoring::{judge_total, sheet_completeness, validate_mark},
    error::ApiError,
    http::{new_id, ok},
    judge::session::JudgeUser,
};

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/judge/save-judge-draft", post(save_draft))
        .route("/api/judge/submit-judge-sheet", post(submit_sheet))
        .route("/api/judge/judge-rounds", get(rounds))
        .route("/api/judge/judge-marking-data", get(marking_data))
}

fn forbidden() -> Response {
    key_err(StatusCode::FORBIDDEN, "forbidden")
}
fn locked() -> Response {
    key_err(StatusCode::CONFLICT, "locked")
}
fn invalid() -> Response {
    key_err(StatusCode::UNPROCESSABLE_ENTITY, "invalid")
}
fn incomplete(missing: usize) -> Response {
    (StatusCode::CONFLICT, Json(json!({ "ok": false, "error": "incomplete", "missing": missing }))).into_response()
}

fn judge_actor(j: &JudgeUser) -> Actor {
    Actor { kind: "judge", id: Some(j.judge_id.clone()), name: Some(j.judge_name.clone()) }
}

fn short<'a>(v: Option<&'a Value>) -> Option<&'a str> {
    v.and_then(Value::as_str).filter(|s| !s.is_empty() && s.len() <= 40)
}

/// Round status when this judge may work on it: assigned, DIGITAL and already seated. Never trusts client ids.
async fn access(c: &mut PgConnection, judge_id: &str, round_id: &str) -> Result<Option<String>, sqlx::Error> {
    sqlx::query_scalar(
        r#"SELECT r.status::text FROM "JudgeAssignment" a JOIN "Round" r ON r.id = a."roundId"
           WHERE a."judgeId" = $1 AND r.id = $2 AND r."markSource"::text IN ('DIGITAL', 'BOTH') AND r.status::text <> 'DRAFT' FOR UPDATE OF r"#,
    )
    .bind(judge_id)
    .bind(round_id)
    .fetch_optional(c)
    .await
}

fn closed(status: &str) -> bool {
    matches!(status, "LOCKED" | "PUBLISHED")
}

/// Per-participant notes live in MarkSheet.notes as JSON {"v":1,"seats":{seatId:text}}.
fn parse_notes(raw: Option<&str>) -> Map<String, Value> {
    raw.and_then(|r| serde_json::from_str::<Value>(r).ok())
        .and_then(|v| v.get("seats").and_then(Value::as_object).cloned())
        .unwrap_or_default()
}

struct Change {
    seat: String,
    criterion: Option<String>,
    /// `Some(None)` clears the cell; `None` leaves it.
    value: Option<Option<f64>>,
    attendance: Option<&'static str>,
    note: Option<String>,
}

fn parse_change(v: &Value) -> Option<Change> {
    let criterion = match v.get("criterionId") {
        None => None,
        x => Some(short(x)?.to_string()),
    };
    let value = match v.get("value") {
        None => None,
        Some(Value::Null) => Some(None),
        Some(x) => Some(Some(x.as_f64()?)),
    };
    let attendance = match v.get("attendance") {
        None => None,
        Some(x) => Some(match x.as_str()? {
            "PRESENT" => "PRESENT",
            "ABSENT" => "ABSENT",
            _ => return None,
        }),
    };
    let note = match v.get("note") {
        None => None,
        Some(x) => Some(x.as_str().filter(|s| s.encode_utf16().count() <= 1000)?.to_string()),
    };
    Some(Change { seat: short(v.get("seatId"))?.to_string(), criterion, value, attendance, note })
}

async fn save_draft(State(s): State<AppState>, judge: JudgeUser, Json(body): Json<Value>) -> Result<Response, ApiError> {
    let changes = body
        .get("changes")
        .and_then(Value::as_array)
        .filter(|a| !a.is_empty() && a.len() <= 300)
        .and_then(|a| a.iter().map(parse_change).collect::<Option<Vec<_>>>());
    let (Some(round_id), Some(changes)) = (short(body.get("roundId")), changes) else { return Ok(invalid()) };
    let mut tx = s.db.begin().await?;
    let Some(status) = access(&mut tx, &judge.judge_id, round_id).await? else { return Ok(forbidden()) };
    if closed(&status) {
        return Ok(locked());
    }
    let criteria = round_criteria(&mut tx, round_id).await?;
    let mut attendance: HashMap<String, String> = seats_of(&mut tx, round_id).await?.into_iter().collect();
    for c in &changes {
        if !attendance.contains_key(&c.seat) {
            return Ok(forbidden());
        }
        if let Some(id) = &c.criterion {
            let Some(k) = criteria.iter().find(|k| &k.id == id) else { return Ok(forbidden()) };
            if let Some(Some(v)) = c.value {
                if !validate_mark(v, k.max, k.step).ok {
                    return Ok(invalid());
                }
            }
        }
    }

    sqlx::query(r#"INSERT INTO "MarkSheet" (id, "roundId", "judgeId", source) VALUES ($1, $2, $3, 'DIGITAL') ON CONFLICT ("roundId", "judgeId") DO NOTHING"#)
        .bind(new_id())
        .bind(round_id)
        .bind(&judge.judge_id)
        .execute(&mut *tx)
        .await?;
    let (sheet_id, sheet_status, raw_notes): (String, String, Option<String>) =
        sqlx::query_as(r#"SELECT id, status::text, notes FROM "MarkSheet" WHERE "roundId" = $1 AND "judgeId" = $2 FOR UPDATE"#)
            .bind(round_id)
            .bind(&judge.judge_id)
            .fetch_one(&mut *tx)
            .await?;
    if sheet_status == "SUBMITTED" {
        return Ok(locked());
    }

    let mut notes = parse_notes(raw_notes.as_deref());
    let mut notes_changed = false;
    let set_attendance = r#"UPDATE "RoundSeat" SET attendance = $2::"Attendance" WHERE id = $1"#;
    for c in changes {
        let before = attendance.get(&c.seat).cloned().unwrap_or_default();
        if let Some(a) = c.attendance.filter(|a| *a != before) {
            sqlx::query(set_attendance).bind(&c.seat).bind(a).execute(&mut *tx).await?;
            attendance.insert(c.seat.clone(), a.to_string());
            audit::write(
                &mut tx,
                AuditEntry {
                    actor: judge_actor(&judge),
                    action: "roundseat.attendance",
                    entity_type: "RoundSeat",
                    entity_id: &c.seat,
                    edition_id: Some(&judge.edition_id),
                    before: Some(json!({ "attendance": before })),
                    after: Some(json!({ "attendance": a })),
                    reason: None,
                    ip: None,
                },
            )
            .await?;
        }
        if let (Some(criterion), Some(value)) = (&c.criterion, c.value) {
            write_mark(&mut tx, &sheet_id, &c.seat, criterion, value).await?;
            if value.is_some() && attendance.get(&c.seat).is_some_and(|a| a == "UNKNOWN") {
                sqlx::query(set_attendance).bind(&c.seat).bind("PRESENT").execute(&mut *tx).await?;
                attendance.insert(c.seat.clone(), "PRESENT".into());
            }
        }
        if let Some(note) = c.note {
            if note.trim().is_empty() {
                notes.remove(&c.seat);
            } else {
                notes.insert(c.seat.clone(), json!(note));
            }
            notes_changed = true;
        }
    }
    if notes_changed {
        sqlx::query(r#"UPDATE "MarkSheet" SET notes = $2 WHERE id = $1"#)
            .bind(&sheet_id)
            .bind(json!({ "v": 1, "seats": notes }).to_string())
            .execute(&mut *tx)
            .await?;
    }
    if status == "SEATED" {
        sqlx::query(r#"UPDATE "Round" SET status = 'MARKING' WHERE id = $1"#).bind(round_id).execute(&mut *tx).await?;
    }
    tx.commit().await?;
    Ok(Json(json!({ "ok": true, "savedAt": iso(Utc::now().naive_utc()) })).into_response())
}

/// Final: after this the judge cannot change marks. Completeness is verified here.
async fn submit_sheet(State(s): State<AppState>, judge: JudgeUser, Json(body): Json<Value>) -> Result<Response, ApiError> {
    let Some(round_id) = short(body.get("roundId")) else { return Ok(invalid()) };
    let mut tx = s.db.begin().await?;
    let Some(status) = access(&mut tx, &judge.judge_id, round_id).await? else { return Ok(forbidden()) };
    if closed(&status) {
        return Ok(locked());
    }
    let criteria: Vec<String> = round_criteria(&mut tx, round_id).await?.into_iter().map(|k| k.id).collect();
    let seats = seats_of(&mut tx, round_id).await?;
    let sheet: Option<(String, String)> = sqlx::query_as(r#"SELECT id, status::text FROM "MarkSheet" WHERE "roundId" = $1 AND "judgeId" = $2 FOR UPDATE"#)
        .bind(round_id)
        .bind(&judge.judge_id)
        .fetch_optional(&mut *tx)
        .await?;
    let Some((sheet_id, sheet_status)) = sheet else { return Ok(incomplete(seats.len() * criteria.len())) };
    if sheet_status == "SUBMITTED" {
        return Ok(locked());
    }
    let unknown = seats.iter().filter(|x| x.1 == "UNKNOWN").count();
    let present: Vec<String> = seats.into_iter().filter(|x| x.1 == "PRESENT").map(|x| x.0).collect();
    let grid = sheet_grid(&mut tx, &sheet_id).await?;
    let check = sheet_completeness(&present, &criteria, &grid);
    if unknown > 0 || !check.complete {
        return Ok(incomplete(check.missing.len() + unknown));
    }
    sqlx::query(r#"UPDATE "MarkSheet" SET status = 'SUBMITTED', "submittedAt" = $2, "submittedByJudge" = true, source = 'DIGITAL' WHERE id = $1"#)
        .bind(&sheet_id)
        .bind(Utc::now().naive_utc())
        .execute(&mut *tx)
        .await?;
    let totals: Vec<f64> = present
        .iter()
        .map(|id| judge_total(&grid.get(id).map(|m| m.values().flatten().copied().collect::<Vec<_>>()).unwrap_or_default()))
        .collect();
    audit::write(
        &mut tx,
        AuditEntry {
            actor: judge_actor(&judge),
            action: "marksheet.submit",
            entity_type: "MarkSheet",
            entity_id: &sheet_id,
            edition_id: Some(&judge.edition_id),
            before: Some(json!({ "status": "DRAFT" })),
            after: Some(json!({ "status": "SUBMITTED", "participants": present.len(), "grandTotal": judge_total(&totals) })),
            reason: None,
            ip: None,
        },
    )
    .await?;
    recompute_round(&mut tx, round_id).await?;
    tx.commit().await?;
    Ok(ok().into_response())
}

const ROUND_HEAD: &str = r#"r.id, r.stage::text AS stage, r.sequence, r.status::text AS status, r."scheduledAt", m.name AS room,
    k.name, k."nameTa", a.name AS cat_name, a."nameTa" AS cat_ta
    FROM "JudgeAssignment" x JOIN "Round" r ON r.id = x."roundId" JOIN "Competition" k ON k.id = r."competitionId"
    JOIN "AgeCategory" a ON a.id = k."ageCategoryId" LEFT JOIN "Room" m ON m.id = r."roomId""#;

async fn rounds(State(s): State<AppState>, judge: JudgeUser, jar: CookieJar, Query(q): Query<HashMap<String, String>>) -> Result<Response, ApiError> {
    let locale = locale_of(&q, &jar);
    let mut c = s.db.acquire().await?;
    let sql = format!(r#"SELECT {ROUND_HEAD} WHERE x."judgeId" = $1 AND r."markSource"::text IN ('DIGITAL', 'BOTH') AND r.status::text <> 'DRAFT'"#);
    let rows = sqlx::query(sqlx::AssertSqlSafe(sql)).bind(&judge.judge_id).fetch_all(&mut *c).await?;
    let mut cards: Vec<(String, String, Value)> = Vec::new();
    for r in rows {
        let id: String = r.get("id");
        let criteria = round_criteria(&mut c, &id).await?.len();
        let sheet: Option<(String, String)> = sqlx::query_as(r#"SELECT id, status::text FROM "MarkSheet" WHERE "roundId" = $1 AND "judgeId" = $2"#)
            .bind(&id)
            .bind(&judge.judge_id)
            .fetch_optional(&mut *c)
            .await?;
        let grid = match &sheet {
            Some(x) => sheet_grid(&mut c, &x.0).await?,
            None => HashMap::new(),
        };
        let active: Vec<String> = seats_of(&mut c, &id).await?.into_iter().filter(|x| x.1 != "ABSENT").map(|x| x.0).collect();
        let done = active.iter().filter(|id| grid.get(*id).map_or(0, HashMap::len) >= criteria).count();
        let stage: String = r.get("stage");
        let competition = localized(locale, r.get("name"), r.get("nameTa"));
        let at = r.get::<Option<NaiveDateTime>, _>("scheduledAt").map(iso);
        let card = json!({
            "roundId": id, "competition": competition, "category": localized(locale, r.get("cat_name"), r.get("cat_ta")),
            "roundLabel": round_label(locale, &stage, r.get("sequence")), "room": r.get::<Option<String>, _>("room"), "scheduledAt": at,
            "status": r.get::<String, _>("status"), "submitted": sheet.is_some_and(|x| x.1 == "SUBMITTED"), "total": active.len(), "done": done,
        });
        cards.push((at.unwrap_or_else(|| "9".into()), competition, card));
    }
    cards.sort_by(|a, b| a.0.cmp(&b.0).then_with(|| a.1.cmp(&b.1)));
    let items: Vec<Value> = cards.into_iter().map(|x| x.2).collect();
    let total = items.len();
    Ok(Json(json!({ "items": items, "total": total })).into_response())
}

async fn marking_data(State(s): State<AppState>, judge: JudgeUser, jar: CookieJar, Query(q): Query<HashMap<String, String>>) -> Result<Response, ApiError> {
    let Some(round_id) = q.get("roundId").filter(|v| !v.is_empty()) else { return Ok(invalid()) };
    let locale = locale_of(&q, &jar);
    let mut c = s.db.acquire().await?;
    let sql = format!(r#"SELECT {ROUND_HEAD} WHERE x."judgeId" = $1 AND r.id = $2 AND r."markSource"::text IN ('DIGITAL', 'BOTH') AND r.status::text <> 'DRAFT'"#);
    let Some(r) = sqlx::query(sqlx::AssertSqlSafe(sql)).bind(&judge.judge_id).bind(round_id).fetch_optional(&mut *c).await? else {
        return Ok(key_err(StatusCode::NOT_FOUND, "notFound"));
    };
    let sheet: Option<(String, String, Option<NaiveDateTime>, Option<String>)> =
        sqlx::query_as(r#"SELECT id, status::text, "submittedAt", notes FROM "MarkSheet" WHERE "roundId" = $1 AND "judgeId" = $2"#)
            .bind(round_id)
            .bind(&judge.judge_id)
            .fetch_optional(&mut *c)
            .await?;
    let grid = match &sheet {
        Some(x) => sheet_grid(&mut c, &x.0).await?,
        None => HashMap::new(),
    };
    let notes = parse_notes(sheet.as_ref().and_then(|x| x.3.as_deref()));
    let criteria = round_criteria(&mut c, round_id).await?;
    let known: HashSet<&str> = criteria.iter().map(|k| k.id.as_str()).collect();
    let seats: Vec<Value> = sqlx::query(
        r#"SELECT s.id, s."seatNumber", s.attendance::text AS attendance, e."indexNumber", p."firstName", p."lastName", p."firstNameTa", p."lastNameTa"
           FROM "RoundSeat" s JOIN "Participation" x ON x.id = s."participationId" JOIN "Entry" e ON e.id = x."entryId"
           JOIN "Person" p ON p.id = e."personId" WHERE s."roundId" = $1 ORDER BY s."seatNumber""#,
    )
    .bind(round_id)
    .fetch_all(&mut *c)
    .await?
    .iter()
    .map(|x| {
        let id: String = x.get("id");
        let name = format!("{} {}", localized(locale, x.get("firstName"), x.get("firstNameTa")), localized(locale, x.get("lastName"), x.get("lastNameTa")));
        let marks: Map<String, Value> = grid.get(&id).map(|m| m.iter().filter(|(k, _)| known.contains(k.as_str())).map(|(k, v)| (k.clone(), json!(v))).collect()).unwrap_or_default();
        let note = notes.get(&id).cloned().unwrap_or_else(|| json!(""));
        json!({
            "seatId": id, "seatNumber": x.get::<i32, _>("seatNumber"), "indexNumber": x.get::<String, _>("indexNumber"), "name": name.trim(),
            "attendance": x.get::<String, _>("attendance"), "marks": marks, "note": note,
        })
    })
    .collect();
    let status: String = r.get("status");
    let round_closed = closed(&status);
    let draft = sheet.as_ref().is_none_or(|x| x.1 == "DRAFT");
    let stage: String = r.get("stage");
    Ok(Json(json!({
        "roundId": round_id,
        "competition": localized(locale, r.get("name"), r.get("nameTa")),
        "category": localized(locale, r.get("cat_name"), r.get("cat_ta")),
        "roundLabel": round_label(locale, &stage, r.get("sequence")),
        "room": r.get::<Option<String>, _>("room"),
        "scheduledAt": r.get::<Option<NaiveDateTime>, _>("scheduledAt").map(iso),
        "editable": !round_closed && draft,
        "submittedAt": sheet.and_then(|x| x.2).map(iso),
        "roundClosed": round_closed,
        "criteria": criteria.iter().map(|k| json!({
            "id": k.id, "name": localized(locale, k.name.clone(), k.name_ta.clone()), "description": k.description, "max": k.max, "step": k.step,
        })).collect::<Vec<_>>(),
        "seats": seats,
    }))
    .into_response())
}
