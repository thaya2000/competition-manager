//! Seating: src/server/actions/seating.ts + queries/seating.ts.
use std::collections::HashMap;

use axum::{
    Json, Router,
    extract::{Query, State},
    http::StatusCode,
    response::{IntoResponse, Response},
    routing::{get, post},
};
use axum_extra::extract::cookie::CookieJar;
use chrono::{NaiveDateTime, TimeZone};
use serde_json::{Value, json};
use sqlx::{PgConnection, Row};

use super::{
    AppState,
    guard::csrf_guarded,
    planning::{actor, invalid, iso, key_err, locale_of, not_found, round_label},
};
use crate::{
    audit::{self, AuditEntry},
    auth::{permissions::Action, session::AuthUser},
    domain::seating::{SeatItem, SeatOrderMode, generate_seat_order},
    error::ApiError,
};

const MAX_SEED: i64 = 2_147_483_647;

pub fn routes() -> Router<AppState> {
    csrf_guarded(
        Router::new()
            .route("/api/seating/set-round-schedule", post(set_round_schedule))
            .route("/api/seating/generate-seating", post(generate_seating))
            .route("/api/seating/mark-seated", post(mark_seated))
            .route("/api/seating/get-seating-data", get(seating_data)),
    )
}

/// Current edition: `cm_edition` cookie, else newest non-archived, else newest (src/lib/edition.ts).
pub(super) async fn current_edition(c: &mut PgConnection, jar: &CookieJar) -> Result<Option<String>, sqlx::Error> {
    let cookie = jar.get("cm_edition").map(|c| c.value().to_string()).unwrap_or_default();
    sqlx::query_scalar(r#"SELECT id FROM "Edition" ORDER BY (id = $1) DESC, (status::text <> 'ARCHIVED') DESC, year DESC LIMIT 1"#)
        .bind(cookie)
        .fetch_optional(c)
        .await
}

struct RoundNow {
    id: String,
    status: String,
    room_id: Option<String>,
    scheduled_at: Option<NaiveDateTime>,
    duration: i32,
}

async fn load_round(c: &mut PgConnection, round_id: &str, edition_id: &str) -> Result<Option<RoundNow>, sqlx::Error> {
    let row = sqlx::query(
        r#"SELECT r.id, r.status::text AS status, r."roomId", r."scheduledAt", r."durationMinutes" FROM "Round" r
           JOIN "Competition" c ON c.id = r."competitionId" JOIN "AgeCategory" a ON a.id = c."ageCategoryId"
           WHERE r.id = $1 AND a."editionId" = $2 FOR UPDATE OF r"#,
    )
    .bind(round_id)
    .bind(edition_id)
    .fetch_optional(c)
    .await?;
    Ok(row.map(|r| RoundNow { id: r.get("id"), status: r.get("status"), room_id: r.get("roomId"), scheduled_at: r.get("scheduledAt"), duration: r.get("durationMinutes") }))
}

/// The time zone the event runs in (TZ_EVENT).
fn event_zone() -> chrono_tz::Tz {
    std::env::var("TZ_EVENT").ok().and_then(|t| t.parse().ok()).unwrap_or(chrono_tz::Asia::Colombo)
}

/// Wall clock "YYYY-MM-DDTHH:mm" in the event time zone (TZ_EVENT) to UTC.
pub(super) fn zoned_to_utc(v: &str) -> Option<NaiveDateTime> {
    let shape = v.len() == 16 && v.bytes().enumerate().all(|(i, b)| match i {
        4 | 7 => b == b'-',
        10 => b == b'T',
        13 => b == b':',
        _ => b.is_ascii_digit(),
    });
    if !shape {
        return None;
    }
    let local = NaiveDateTime::parse_from_str(v, "%Y-%m-%dT%H:%M").ok()?;
    let tz = event_zone();
    tz.from_local_datetime(&local).earliest().map(|d| d.naive_utc())
}

async fn set_round_schedule(State(s): State<AppState>, user: AuthUser, jar: CookieJar, Json(body): Json<Value>) -> Result<Response, ApiError> {
    user.require(Action::PlanningManage)?;
    // `Some(None)` = explicit null; a missing key is invalid.
    let nullable = |k: &str| match body.get(k) {
        Some(Value::Null) => Some(None),
        Some(Value::String(v)) if !v.is_empty() => Some(Some(v.as_str())),
        _ => None,
    };
    let round_id = body.get("roundId").and_then(Value::as_str).filter(|v| !v.is_empty());
    let duration = match body.get("durationMinutes") {
        None => Some(None),
        Some(v) => v.as_f64().filter(|n| n.fract() == 0.0 && (5.0..=1440.0).contains(n)).map(|n| Some(n as i32)),
    };
    let (Some(round_id), Some(room_id), Some(at), Some(duration)) = (round_id, nullable("roomId"), nullable("scheduledAt"), duration) else {
        return Ok(invalid());
    };
    let scheduled = match at {
        None => None,
        Some(v) => match zoned_to_utc(v) {
            Some(t) => Some(t),
            None => return Ok(invalid()),
        },
    };

    let mut tx = s.db.begin().await?;
    let Some(edition_id) = current_edition(&mut tx, &jar).await? else { return Ok(not_found()) };
    let Some(round) = load_round(&mut tx, round_id, &edition_id).await? else { return Ok(not_found()) };
    if matches!(round.status.as_str(), "LOCKED" | "PUBLISHED") {
        return Ok(key_err(StatusCode::CONFLICT, "locked"));
    }
    if let Some(room) = room_id {
        let found: Option<String> = sqlx::query_scalar(r#"SELECT id FROM "Room" WHERE id = $1 AND "editionId" = $2"#)
            .bind(room)
            .bind(&edition_id)
            .fetch_optional(&mut *tx)
            .await?;
        if found.is_none() {
            return Ok(not_found());
        }
    }
    let minutes = duration.unwrap_or(round.duration);
    sqlx::query(r#"UPDATE "Round" SET "roomId" = $2, "scheduledAt" = $3, "durationMinutes" = $4 WHERE id = $1"#)
        .bind(&round.id)
        .bind(room_id)
        .bind(scheduled)
        .bind(minutes)
        .execute(&mut *tx)
        .await?;
    audit::write(
        &mut tx,
        AuditEntry {
            actor: actor(&user),
            action: "round.schedule",
            entity_type: "Round",
            entity_id: &round.id,
            edition_id: Some(&edition_id),
            before: Some(json!({ "roomId": round.room_id, "scheduledAt": round.scheduled_at.map(iso), "durationMinutes": round.duration })),
            after: Some(json!({ "roomId": room_id, "scheduledAt": scheduled.map(iso), "durationMinutes": minutes })),
            reason: None,
            ip: None,
        },
    )
    .await?;
    tx.commit().await?;
    Ok(Json(json!({ "ok": true, "scheduledAt": scheduled.map(iso), "durationMinutes": minutes })).into_response())
}

async fn generate_seating(State(s): State<AppState>, user: AuthUser, jar: CookieJar, Json(body): Json<Value>) -> Result<Response, ApiError> {
    user.require(Action::PlanningManage)?;
    let round_id = body.get("roundId").and_then(Value::as_str).filter(|v| !v.is_empty());
    let mode = match body.get("mode").and_then(Value::as_str) {
        Some("INDEX") => Some(SeatOrderMode::Index),
        Some("RANDOM") => Some(SeatOrderMode::Random),
        _ => None,
    };
    let seed = match body.get("seed") {
        None => Some(None),
        Some(v) => v.as_f64().filter(|n| n.fract() == 0.0 && (0.0..=MAX_SEED as f64).contains(n)).map(|n| Some(n as i64)),
    };
    let (Some(round_id), Some(mode), Some(seed)) = (round_id, mode, seed) else { return Ok(invalid()) };

    let mut tx = s.db.begin().await?;
    let Some(edition_id) = current_edition(&mut tx, &jar).await? else { return Ok(not_found()) };
    let Some(round) = load_round(&mut tx, round_id, &edition_id).await? else { return Ok(not_found()) };
    if !matches!(round.status.as_str(), "DRAFT" | "SEATED") {
        return Ok(key_err(StatusCode::CONFLICT, "locked"));
    }
    let seed = (mode == SeatOrderMode::Random).then(|| seed.unwrap_or_else(|| i64::from(rand::random::<u32>()) % MAX_SEED));
    let items: Vec<SeatItem> = sqlx::query_as::<_, (String, String)>(
        r#"SELECT s.id, e."indexNumber" FROM "RoundSeat" s JOIN "Participation" p ON p.id = s."participationId"
           JOIN "Entry" e ON e.id = p."entryId" WHERE s."roundId" = $1"#,
    )
    .bind(&round.id)
    .fetch_all(&mut *tx)
    .await?
    .into_iter()
    .map(|(id, index_number)| SeatItem { id, index_number })
    .collect();
    if items.is_empty() {
        return Ok(key_err(StatusCode::CONFLICT, "noSeats"));
    }
    let order = generate_seat_order(&items, mode, seed.unwrap_or(1));
    // Two passes avoid tripping the unique (roundId, seatNumber) mid-update.
    for sign in [-1i32, 1] {
        for (i, id) in order.iter().enumerate() {
            sqlx::query(r#"UPDATE "RoundSeat" SET "seatNumber" = $2 WHERE id = $1"#).bind(id).bind(sign * (i as i32 + 1)).execute(&mut *tx).await?;
        }
    }
    let mode_key = if mode == SeatOrderMode::Random { "RANDOM" } else { "INDEX" };
    audit::write(
        &mut tx,
        AuditEntry {
            actor: actor(&user),
            action: "round.seatOrder",
            entity_type: "Round",
            entity_id: &round.id,
            edition_id: Some(&edition_id),
            before: None,
            after: Some(json!({ "mode": mode_key, "seed": seed, "seats": items.len() })),
            reason: None,
            ip: None,
        },
    )
    .await?;
    tx.commit().await?;
    Ok(Json(json!({ "ok": true, "seed": seed })).into_response())
}

async fn mark_seated(State(s): State<AppState>, user: AuthUser, jar: CookieJar, Json(body): Json<Value>) -> Result<Response, ApiError> {
    user.require(Action::PlanningManage)?;
    let ids = body
        .get("roundIds")
        .and_then(Value::as_array)
        .filter(|a| !a.is_empty() && a.len() <= 500)
        .and_then(|a| a.iter().map(|v| v.as_str().filter(|s| !s.is_empty()).map(String::from)).collect::<Option<Vec<_>>>());
    let Some(ids) = ids else { return Ok(invalid()) };

    let mut tx = s.db.begin().await?;
    let Some(edition_id) = current_edition(&mut tx, &jar).await? else { return Ok(not_found()) };
    let rows = sqlx::query(
        r#"SELECT r.id, r.status::text AS status, r."roomId" IS NOT NULL AND r."scheduledAt" IS NOT NULL
                  AND EXISTS (SELECT 1 FROM "RoundSeat" s WHERE s."roundId" = r.id) AS ready
           FROM "Round" r JOIN "Competition" c ON c.id = r."competitionId" JOIN "AgeCategory" a ON a.id = c."ageCategoryId"
           WHERE r.id = ANY($1) AND a."editionId" = $2 ORDER BY r.id FOR UPDATE OF r"#,
    )
    .bind(&ids)
    .bind(&edition_id)
    .fetch_all(&mut *tx)
    .await?;
    let (mut seated, mut skipped) = (Vec::<String>::new(), Vec::<String>::new());
    for r in rows {
        let id: String = r.get("id");
        if r.get::<String, _>("status") != "DRAFT" || !r.get::<bool, _>("ready") {
            skipped.push(id);
            continue;
        }
        sqlx::query(r#"UPDATE "Round" SET status = 'SEATED' WHERE id = $1"#).bind(&id).execute(&mut *tx).await?;
        audit::write(
            &mut tx,
            AuditEntry {
                actor: actor(&user),
                action: "round.seated",
                entity_type: "Round",
                entity_id: &id,
                edition_id: Some(&edition_id),
                before: Some(json!({ "status": "DRAFT" })),
                after: Some(json!({ "status": "SEATED" })),
                reason: None,
                ip: None,
            },
        )
        .await?;
        seated.push(id);
    }
    tx.commit().await?;
    if seated.is_empty() {
        return Ok(key_err(StatusCode::CONFLICT, "needsRoomAndTime"));
    }
    Ok(Json(json!({ "ok": true, "seated": seated, "skipped": skipped })).into_response())
}

async fn seating_data(State(s): State<AppState>, user: AuthUser, jar: CookieJar, Query(q): Query<HashMap<String, String>>) -> Result<Response, ApiError> {
    user.require(Action::PlanningManage)?;
    let Some(edition_id) = q.get("editionId").filter(|v| !v.is_empty()) else { return Ok(invalid()) };
    super::planning::ensure_rounds(&s.db, edition_id, &user).await?;
    let locale = locale_of(&q, &jar);
    let rounds: Vec<Value> = sqlx::query(
        r#"SELECT r.id, r.stage::text AS stage, r.sequence, r.status::text AS status, c.name, c."nameTa", a.name AS cat_name, a."nameTa" AS cat_ta,
                  r."roomId", r."scheduledAt", r."durationMinutes", c."roomIds", (SELECT COUNT(*) FROM "RoundSeat" s WHERE s."roundId" = r.id) AS seats
           FROM "Round" r JOIN "Competition" c ON c.id = r."competitionId" JOIN "AgeCategory" a ON a.id = c."ageCategoryId"
           WHERE a."editionId" = $1 ORDER BY a."sortOrder", c."sortOrder", r.sequence"#,
    )
    .bind(edition_id)
    .fetch_all(&s.db)
    .await?
    .iter()
    .map(|r| {
        let stage: String = r.get("stage");
        json!({
            "id": r.get::<String, _>("id"), "label": round_label(locale, &stage, r.get("sequence")), "stage": stage, "status": r.get::<String, _>("status"),
            "competition": { "name": r.get::<String, _>("name"), "nameTa": r.get::<Option<String>, _>("nameTa") },
            "category": { "name": r.get::<String, _>("cat_name"), "nameTa": r.get::<Option<String>, _>("cat_ta") },
            "roomId": r.get::<Option<String>, _>("roomId"), "scheduledAt": r.get::<Option<NaiveDateTime>, _>("scheduledAt").map(iso),
            "seats": r.get::<i64, _>("seats"), "durationMinutes": r.get::<i32, _>("durationMinutes"),
            "allowedRoomIds": r.get::<Vec<String>, _>("roomIds"),
        })
    })
    .collect();
    let rooms: Vec<Value> = sqlx::query_as::<_, (String, String, Option<String>, i32)>(
        r#"SELECT id, name, building, capacity FROM "Room" WHERE "editionId" = $1 ORDER BY building, name"#,
    )
    .bind(edition_id)
    .fetch_all(&s.db)
    .await?
    .into_iter()
    .map(|(id, name, building, capacity)| json!({ "id": id, "name": name, "building": building, "capacity": capacity }))
    .collect();
    Ok(Json(json!({ "rounds": rounds, "rooms": rooms, "timeZone": event_zone().name() })).into_response())
}

#[cfg(test)]
mod tests {
    use super::zoned_to_utc;

    #[test]
    fn colombo_wall_clock_to_utc() {
        assert_eq!(zoned_to_utc("2026-03-01T09:00").map(|t| t.to_string()), Some("2026-03-01 03:30:00".into()));
        assert_eq!(zoned_to_utc("2026-3-1T9:00"), None);
        assert_eq!(zoned_to_utc("2026-02-30T09:00"), None);
    }
}
