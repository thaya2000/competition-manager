//! Results, winner approval and publishing: src/server/actions/results.ts + queries/results.ts + the XLSX export.
use std::collections::{HashMap, HashSet};

use axum::{
    Json, Router,
    body::Bytes,
    extract::{Query, State},
    http::{StatusCode, header},
    response::{IntoResponse, Response},
    routing::{get, post},
};
use axum_extra::extract::cookie::CookieJar;
use chrono::{NaiveDateTime, Utc};
use rust_xlsxwriter::{Format, Workbook, XlsxError};
use serde_json::{Value, json};
use sqlx::{PgConnection, Row};

use super::{
    AppState,
    guard::csrf_guarded,
    planning::{actor, key_err, locale_of, localized, not_found, round_label},
    seating::current_edition,
};
use crate::{
    audit::{self, AuditEntry},
    auth::{permissions::Action, session::AuthUser},
    domain::{
        advancement::{AdvEntry, AdvHeat, compute_advancement},
        ranking::{RankInput, RankingMode, rank, winners},
        scoring::judge_total,
    },
    error::ApiError,
    http::{new_id, ok},
};

pub fn routes() -> Router<AppState> {
    csrf_guarded(
        Router::new()
            .route("/api/results/approve-winners", post(approve_winners))
            .route("/api/results/set-winner-places", post(set_winner_places))
            .route("/api/results/publish-results", post(publish))
            .route("/api/results/unpublish-results", post(unpublish))
            .route("/api/results/revoke-approval", post(revoke))
            .route("/api/results/list-result-competitions", get(list_competitions))
            .route("/api/results/get-competition-results", get(competition_results))
            .route("/api/export/results", get(export)),
    )
}

fn conflict(key: &str) -> Response {
    key_err(StatusCode::CONFLICT, key)
}

fn text(locale_file: &Value, path: &[&str]) -> String {
    path.iter().fold(locale_file, |v, k| &v[*k]).as_str().unwrap_or_default().to_string()
}

// ───────────────────────── approve / publish ─────────────────────────

struct Round {
    id: String,
    stage: String,
    status: String,
    approved_at: Option<NaiveDateTime>,
    needs_review: bool,
    competition_id: String,
    winner_places: i32,
    edition_id: String,
    mode: String,
}

async fn load_round(c: &mut PgConnection, id: &str) -> Result<Option<Round>, sqlx::Error> {
    let row = sqlx::query(
        r#"SELECT r.id, r.stage::text AS stage, r.status::text AS status, r."approvedAt", r."needsReview", r."competitionId",
                  c."winnerPlaces", a."editionId", e."rankingMode"::text AS mode
           FROM "Round" r JOIN "Competition" c ON c.id = r."competitionId" JOIN "AgeCategory" a ON a.id = c."ageCategoryId"
           JOIN "Edition" e ON e.id = a."editionId" WHERE r.id = $1 FOR UPDATE OF r"#,
    )
    .bind(id)
    .fetch_optional(c)
    .await?;
    Ok(row.map(|r| Round {
        id: r.get("id"),
        stage: r.get("stage"),
        status: r.get("status"),
        approved_at: r.get("approvedAt"),
        needs_review: r.get("needsReview"),
        competition_id: r.get("competitionId"),
        winner_places: r.get("winnerPlaces"),
        edition_id: r.get("editionId"),
        mode: r.get("mode"),
    }))
}

fn ranking_mode(s: &str) -> RankingMode {
    if s == "DENSE" { RankingMode::Dense } else { RankingMode::Standard }
}

fn round_id(body: &Bytes) -> Option<(Value, String)> {
    let v: Value = serde_json::from_slice(body).ok()?;
    let id = v["roundId"].as_str().filter(|s| !s.is_empty() && s.len() <= 40)?.to_string();
    Some((v, id))
}

fn bad() -> Response {
    key_err(StatusCode::UNPROCESSABLE_ENTITY, "INVALID")
}

async fn log(c: &mut PgConnection, user: &AuthUser, round: &Round, action: &str, before: Value, after: Value, reason: Option<&str>) -> Result<(), sqlx::Error> {
    audit::write(
        c,
        AuditEntry { actor: actor(user), action, entity_type: "Round", entity_id: &round.id, edition_id: Some(&round.edition_id), before: Some(before), after: Some(after), reason, ip: None },
    )
    .await
}

async fn awards_of(c: &mut PgConnection, competition_id: &str) -> Result<Vec<Value>, sqlx::Error> {
    let rows: Vec<(String, i32)> = sqlx::query_as(
        r#"SELECT w."participationId", w.place FROM "Award" w JOIN "Participation" p ON p.id = w."participationId" WHERE p."competitionId" = $1"#,
    )
    .bind(competition_id)
    .fetch_all(c)
    .await?;
    Ok(rows.into_iter().map(|(p, place)| json!({ "participationId": p, "place": place })).collect())
}

async fn delete_awards(c: &mut PgConnection, competition_id: &str) -> Result<(), sqlx::Error> {
    sqlx::query(r#"DELETE FROM "Award" WHERE "participationId" IN (SELECT id FROM "Participation" WHERE "competitionId" = $1)"#)
        .bind(competition_id)
        .execute(c)
        .await?;
    Ok(())
}

async fn approve_winners(user: AuthUser, State(s): State<AppState>, body: Bytes) -> Result<Response, ApiError> {
    let Some((_, id)) = round_id(&body) else { return Ok(bad()) };
    user.require(Action::WinnersApprove)?;
    let mut tx = s.db.begin().await?;
    let Some(round) = load_round(&mut tx, &id).await? else { return Ok(key_err(StatusCode::NOT_FOUND, "NOT_FOUND")) };
    if round.stage == "HEAT" {
        return Ok(conflict("NOT_FINAL"));
    }
    if round.status != "LOCKED" && round.status != "PUBLISHED" {
        return Ok(conflict("NOT_LOCKED"));
    }
    let seats: Vec<(String, String, Option<f64>)> = sqlx::query_as(
        r#"SELECT s."participationId", s.attendance::text, r.average::float8 FROM "RoundSeat" s
           LEFT JOIN "RoundResult" r ON r."seatId" = s.id WHERE s."roundId" = $1 ORDER BY s."seatNumber""#,
    )
    .bind(&round.id)
    .fetch_all(&mut *tx)
    .await?;
    let inputs: Vec<RankInput> = seats.into_iter().map(|(p, att, score)| RankInput { id: p, score, present: att == "PRESENT" }).collect();
    let won = winners(&rank(&inputs, ranking_mode(&round.mode)), round.winner_places.max(0) as u32);
    if won.is_empty() {
        return Ok(conflict("NO_WINNERS"));
    }
    let previous = awards_of(&mut tx, &round.competition_id).await?;
    delete_awards(&mut tx, &round.competition_id).await?;
    let now = Utc::now().naive_utc();
    for w in &won {
        sqlx::query(r#"INSERT INTO "Award" (id, "participationId", place, "approvedById", "approvedAt") VALUES ($1, $2, $3, $4, $5)"#)
            .bind(new_id())
            .bind(&w.id)
            .bind(w.place.unwrap_or_default() as i32)
            .bind(&user.id)
            .bind(now)
            .execute(&mut *tx)
            .await?;
    }
    sqlx::query(r#"UPDATE "Round" SET "approvedAt" = $2, "approvedById" = $3, "needsReview" = false WHERE id = $1"#)
        .bind(&round.id)
        .bind(now)
        .bind(&user.id)
        .execute(&mut *tx)
        .await?;
    let after: Vec<Value> = won.iter().map(|w| json!({ "participationId": w.id, "place": w.place })).collect();
    let before = json!({ "awards": previous, "approvedAt": round.approved_at });
    log(&mut tx, &user, &round, "winners.approve", before, json!({ "awards": after }), None).await?;
    tx.commit().await?;
    Ok(Json(json!({ "ok": true, "count": won.len() })).into_response())
}

/// How many places get a winner certificate. Settled here, just before the winners are approved.
async fn set_winner_places(user: AuthUser, State(s): State<AppState>, body: Bytes) -> Result<Response, ApiError> {
    let Some((v, id)) = round_id(&body) else { return Ok(bad()) };
    user.require(Action::WinnersApprove)?;
    let Some(places) = v.get("winnerPlaces").and_then(Value::as_i64).filter(|n| (1..=10).contains(n)) else { return Ok(bad()) };
    let mut tx = s.db.begin().await?;
    let Some(round) = load_round(&mut tx, &id).await? else { return Ok(key_err(StatusCode::NOT_FOUND, "NOT_FOUND")) };
    if !awards_of(&mut tx, &round.competition_id).await?.is_empty() {
        return Ok(conflict("PLACES_LOCKED"));
    }
    sqlx::query(r#"UPDATE "Competition" SET "winnerPlaces" = $2 WHERE id = $1"#).bind(&round.competition_id).bind(places as i32).execute(&mut *tx).await?;
    log(&mut tx, &user, &round, "winners.places", json!({ "winnerPlaces": round.winner_places }), json!({ "winnerPlaces": places }), None).await?;
    tx.commit().await?;
    Ok(ok().into_response())
}

async fn publish(user: AuthUser, State(s): State<AppState>, body: Bytes) -> Result<Response, ApiError> {
    let Some((_, id)) = round_id(&body) else { return Ok(bad()) };
    user.require(Action::WinnersApprove)?;
    let mut tx = s.db.begin().await?;
    let Some(round) = load_round(&mut tx, &id).await? else { return Ok(key_err(StatusCode::NOT_FOUND, "NOT_FOUND")) };
    if round.approved_at.is_none() {
        return Ok(conflict("NOT_APPROVED"));
    }
    if round.needs_review {
        return Ok(conflict("NEEDS_REVIEW"));
    }
    sqlx::query(r#"UPDATE "Round" SET status = 'PUBLISHED'::"RoundStatus", "publishedAt" = $2 WHERE id = $1"#)
        .bind(&round.id)
        .bind(Utc::now().naive_utc())
        .execute(&mut *tx)
        .await?;
    log(&mut tx, &user, &round, "results.publish", json!({ "status": round.status }), json!({ "status": "PUBLISHED" }), None).await?;
    tx.commit().await?;
    Ok(ok().into_response())
}

async fn unpublish(user: AuthUser, State(s): State<AppState>, body: Bytes) -> Result<Response, ApiError> {
    let Some((_, id)) = round_id(&body) else { return Ok(bad()) };
    user.require(Action::WinnersApprove)?;
    let mut tx = s.db.begin().await?;
    let Some(round) = load_round(&mut tx, &id).await? else { return Ok(key_err(StatusCode::NOT_FOUND, "NOT_FOUND")) };
    if round.status != "PUBLISHED" {
        return Ok(conflict("NOT_PUBLISHED"));
    }
    sqlx::query(r#"UPDATE "Round" SET status = 'LOCKED'::"RoundStatus", "publishedAt" = NULL WHERE id = $1"#)
        .bind(&round.id)
        .execute(&mut *tx)
        .await?;
    log(&mut tx, &user, &round, "results.unpublish", json!({ "status": "PUBLISHED" }), json!({ "status": "LOCKED" }), None).await?;
    tx.commit().await?;
    Ok(ok().into_response())
}

async fn revoke(user: AuthUser, State(s): State<AppState>, body: Bytes) -> Result<Response, ApiError> {
    let Some((input, id)) = round_id(&body) else { return Ok(bad()) };
    let reason = input["reason"].as_str().map(str::trim).filter(|r| (3..=500).contains(&r.encode_utf16().count()));
    let Some(reason) = reason else { return Ok(bad()) };
    user.require(Action::WinnersApprove)?;
    let mut tx = s.db.begin().await?;
    let Some(round) = load_round(&mut tx, &id).await? else { return Ok(key_err(StatusCode::NOT_FOUND, "NOT_FOUND")) };
    if round.approved_at.is_none() {
        return Ok(conflict("NOT_APPROVED"));
    }
    let printed = printed_winners(&mut tx, &round.competition_id).await?;
    if printed > 0 && input["acknowledgePrinted"].as_bool() != Some(true) {
        return Ok((StatusCode::CONFLICT, Json(json!({ "ok": false, "error": "PRINTED", "detail": printed.to_string() }))).into_response());
    }
    let awards = awards_of(&mut tx, &round.competition_id).await?;
    delete_awards(&mut tx, &round.competition_id).await?;
    let status = if round.status == "PUBLISHED" { "LOCKED".to_string() } else { round.status.clone() };
    sqlx::query(r#"UPDATE "Round" SET "approvedAt" = NULL, "approvedById" = NULL, "publishedAt" = NULL, status = $2::"RoundStatus" WHERE id = $1"#)
        .bind(&round.id)
        .bind(&status)
        .execute(&mut *tx)
        .await?;
    let before = json!({ "awards": awards, "status": round.status, "approvedAt": round.approved_at, "printedCertificates": printed });
    log(&mut tx, &user, &round, "winners.revoke", before, json!({ "awards": [], "status": status }), Some(reason)).await?;
    tx.commit().await?;
    Ok(ok().into_response())
}

async fn printed_winners(c: &mut PgConnection, competition_id: &str) -> Result<i64, sqlx::Error> {
    sqlx::query_scalar(
        r#"SELECT COUNT(*) FROM "Certificate" t JOIN "Participation" p ON p.id = t."participationId"
           WHERE p."competitionId" = $1 AND t.kind::text = 'WINNER' AND t."printCount" > 0"#,
    )
    .bind(competition_id)
    .fetch_one(c)
    .await
}

// ───────────────────────── queries ─────────────────────────

/// All competitions of an edition with their rounds' state, in category then competition order.
async fn competitions(c: &mut PgConnection, edition_id: &str, locale: &str) -> Result<Vec<Value>, sqlx::Error> {
    let rows = sqlx::query(
        r#"SELECT k.id, k.name, k."nameTa", a.name AS category, a."nameTa" AS category_ta, a."sortOrder" AS category_sort, k."sortOrder",
                  r.id AS round_id, r.stage::text AS stage, r.sequence, r.status::text AS status, r."approvedAt" IS NOT NULL AS approved, r."needsReview"
           FROM "Competition" k JOIN "AgeCategory" a ON a.id = k."ageCategoryId" LEFT JOIN "Round" r ON r."competitionId" = k.id
           WHERE a."editionId" = $1 ORDER BY a."sortOrder", k."sortOrder", k.id, r.sequence"#,
    )
    .bind(edition_id)
    .fetch_all(c)
    .await?;
    let mut out: Vec<Value> = Vec::new();
    for r in rows {
        let id: String = r.get("id");
        if out.last().is_none_or(|v| v["id"] != id.as_str()) {
            out.push(json!({
                "id": id,
                "name": localized(locale, r.get("name"), r.get("nameTa")),
                "category": localized(locale, r.get("category"), r.get("category_ta")),
                "categorySort": r.get::<i32, _>("category_sort"),
                "sortOrder": r.get::<i32, _>("sortOrder"),
                "rounds": [],
            }));
        }
        let Some(round_id) = r.get::<Option<String>, _>("round_id") else { continue };
        let stage: String = r.get("stage");
        let round = json!({
            "id": round_id,
            "label": round_label(locale, &stage, r.get("sequence")),
            "stage": stage,
            "status": r.get::<String, _>("status"),
            "approved": r.get::<bool, _>("approved"),
            "needsReview": r.get::<bool, _>("needsReview"),
        });
        if let Some(list) = out.last_mut().and_then(|v| v["rounds"].as_array_mut()) {
            list.push(round);
        }
    }
    Ok(out)
}

async fn results_of(c: &mut PgConnection, competition_id: &str, locale: &str) -> Result<Option<Value>, sqlx::Error> {
    let Some(comp) = sqlx::query(
        r#"SELECT k.id, k.name, k."nameTa", k."winnerPlaces", a.name AS category, a."nameTa" AS category_ta,
                  e."rankingMode"::text AS mode, e."publicResultsEnabled"
           FROM "Competition" k JOIN "AgeCategory" a ON a.id = k."ageCategoryId" JOIN "Edition" e ON e.id = a."editionId" WHERE k.id = $1"#,
    )
    .bind(competition_id)
    .fetch_optional(&mut *c)
    .await?
    else {
        return Ok(None);
    };
    let winner_places: i32 = comp.get("winnerPlaces");
    let mode = ranking_mode(comp.get::<String, _>("mode").as_str());
    let printed = printed_winners(c, competition_id).await?;
    let rounds = sqlx::query(
        r#"SELECT id, stage::text AS stage, sequence, status::text AS status, "needsReview", "lockReason", "approvedAt" IS NOT NULL AS approved, "advanceCount"
           FROM "Round" WHERE "competitionId" = $1 ORDER BY sequence"#,
    )
    .bind(competition_id)
    .fetch_all(&mut *c)
    .await?;

    let mut out = Vec::new();
    for r in rounds {
        let round_id: String = r.get("id");
        let stage: String = r.get("stage");
        let advance_count: Option<i32> = r.get("advanceCount");
        let judges: Vec<(i32, String, String, bool)> = sqlx::query_as(
            r#"SELECT a.slot, a."judgeId", j.name, EXISTS (SELECT 1 FROM "MarkSheet" s WHERE s."roundId" = a."roundId" AND s."judgeId" = a."judgeId" AND s.status::text = 'SUBMITTED')
               FROM "JudgeAssignment" a JOIN "Judge" j ON j.id = a."judgeId" WHERE a."roundId" = $1 ORDER BY a.slot"#,
        )
        .bind(&round_id)
        .fetch_all(&mut *c)
        .await?;
        let marks: Vec<(String, String, f64)> = sqlx::query_as(
            r#"SELECT m."seatId", s."judgeId", m.value::float8 FROM "MarkSheet" s JOIN "Mark" m ON m."sheetId" = s.id
               WHERE s."roundId" = $1 AND s.status::text = 'SUBMITTED'"#,
        )
        .bind(&round_id)
        .fetch_all(&mut *c)
        .await?;
        let mut values: HashMap<(String, String), Vec<f64>> = HashMap::new();
        for (seat, judge, v) in marks {
            values.entry((seat, judge)).or_default().push(v);
        }
        let seats = sqlx::query(
            r#"SELECT s.id, s."participationId", s.attendance::text AS attendance, x.average::float8 AS average,
                      n."indexNumber", n.school, p."firstName", p."lastName", p."firstNameTa", p."lastNameTa"
               FROM "RoundSeat" s LEFT JOIN "RoundResult" x ON x."seatId" = s.id
               JOIN "Participation" q ON q.id = s."participationId" JOIN "Entry" n ON n.id = q."entryId" JOIN "Person" p ON p.id = n."personId"
               WHERE s."roundId" = $1 ORDER BY s."seatNumber""#,
        )
        .bind(&round_id)
        .fetch_all(&mut *c)
        .await?;

        let inputs: Vec<RankInput> = seats
            .iter()
            .map(|s| RankInput { id: s.get("id"), score: s.get("average"), present: s.get::<String, _>("attendance") == "PRESENT" })
            .collect();
        let ranked = rank(&inputs, mode);
        let place_of: HashMap<&str, Option<u32>> = ranked.iter().map(|x| (x.id.as_str(), x.place)).collect();
        let win = if stage == "HEAT" { vec![] } else { winners(&ranked, winner_places.max(0) as u32) };
        let win_ids: HashSet<&str> = win.iter().map(|w| w.id.as_str()).collect();

        let mut notice = Value::Null;
        let mut advancing: HashSet<String> = HashSet::new();
        let mut tied: HashSet<String> = HashSet::new();
        if let Some(n) = advance_count.filter(|n| stage == "HEAT" && *n != 0) {
            let entries = inputs.iter().map(|i| AdvEntry { id: i.id.clone(), score: i.score, present: i.present }).collect();
            let res = compute_advancement(&[AdvHeat { heat: round_id.clone(), entries, advance_count: None }], n.into());
            advancing = res.advancing.iter().map(|a| a.id.clone()).collect();
            if let Some(first) = res.notices.first() {
                notice = json!({ "actual": first.actual, "advanceCount": first.advance_count, "extra": first.extra, "score": first.score });
                tied = res.advancing.iter().filter(|a| a.score == first.score).map(|a| a.id.clone()).collect();
            }
        }

        let mut rows: Vec<(u32, String, Value)> = Vec::new();
        for (s, input) in seats.iter().zip(&inputs) {
            let first = localized(locale, s.get("firstName"), s.get("firstNameTa"));
            let last = localized(locale, s.get("lastName"), s.get("lastNameTa"));
            let name = format!("{first} {last}").trim().to_string();
            let place = place_of.get(input.id.as_str()).copied().flatten();
            let totals: Vec<Option<f64>> = judges
                .iter()
                .map(|(_, judge, _, submitted)| values.get(&(input.id.clone(), judge.clone())).filter(|_| *submitted).map(|v| judge_total(v)))
                .collect();
            let row = json!({
                "seatId": input.id,
                "participationId": s.get::<String, _>("participationId"),
                "place": place,
                "indexNumber": s.get::<String, _>("indexNumber"),
                "name": name,
                "school": s.get::<String, _>("school"),
                "present": input.present,
                "attendance": s.get::<String, _>("attendance"),
                "judgeTotals": totals,
                "average": input.score,
                "advances": advancing.contains(&input.id),
                "tieAdvance": tied.contains(&input.id),
                "winner": win_ids.contains(input.id.as_str()),
            });
            rows.push((place.unwrap_or(u32::MAX), name.to_lowercase(), row));
        }
        rows.sort_by(|a, b| a.0.cmp(&b.0).then_with(|| a.1.cmp(&b.1)));

        out.push(json!({
            "id": round_id,
            "label": round_label(locale, &stage, r.get("sequence")),
            "stage": stage,
            "status": r.get::<String, _>("status"),
            "needsReview": r.get::<bool, _>("needsReview"),
            "lockReason": r.get::<Option<String>, _>("lockReason"),
            "approved": r.get::<bool, _>("approved"),
            "judges": judges.iter().map(|(slot, _, name, submitted)| json!({ "slot": slot, "name": name, "submitted": submitted })).collect::<Vec<_>>(),
            "rows": rows.into_iter().map(|r| r.2).collect::<Vec<_>>(),
            "advanceCount": advance_count,
            "advanceNotice": notice,
            "winnerPlaces": winner_places,
            "winnerCount": win.len(),
            "printedCertificates": printed,
        }));
    }
    Ok(Some(json!({
        "id": comp.get::<String, _>("id"),
        "name": localized(locale, comp.get("name"), comp.get("nameTa")),
        "category": localized(locale, comp.get("category"), comp.get("category_ta")),
        "winnerPlaces": winner_places,
        "publicEnabled": comp.get::<bool, _>("publicResultsEnabled"),
        "rounds": out,
    })))
}

async fn list_competitions(_user: AuthUser, State(s): State<AppState>, jar: CookieJar, Query(q): Query<HashMap<String, String>>) -> Result<Response, ApiError> {
    let mut c = s.db.acquire().await?;
    let edition = match q.get("editionId") {
        Some(id) => Some(id.clone()),
        None => current_edition(&mut c, &jar).await?,
    };
    let list = match edition {
        Some(e) => competitions(&mut c, &e, locale_of(&q, &jar)).await?,
        None => vec![],
    };
    Ok(Json(list).into_response())
}

async fn competition_results(_user: AuthUser, State(s): State<AppState>, jar: CookieJar, Query(q): Query<HashMap<String, String>>) -> Result<Response, ApiError> {
    let mut c = s.db.acquire().await?;
    let id = q.get("competitionId").map(String::as_str).unwrap_or_default();
    Ok(match results_of(&mut c, id, locale_of(&q, &jar)).await? {
        Some(v) => Json(v).into_response(),
        None => not_found(),
    })
}

// ───────────────────────── XLSX export ─────────────────────────

fn sheet_name(s: &str, used: &mut HashSet<String>) -> String {
    let clean: String = s.chars().map(|c| if "\\/?*[]:".contains(c) { ' ' } else { c }).collect();
    let mut base: String = clean.chars().take(28).collect();
    if base.trim().is_empty() {
        base = "Sheet".into();
    }
    let mut n = 2;
    while used.contains(&base.to_lowercase()) {
        base = format!("{} {n}", base.chars().take(25).collect::<String>());
        n += 1;
    }
    used.insert(base.to_lowercase());
    base
}

/// One worksheet per round that has seats marked or has left DRAFT.
fn results_workbook(comps: &[Value], m: &Value) -> Result<Vec<u8>, XlsxError> {
    let mut wb = Workbook::new();
    let mut used = HashSet::new();
    let bold = Format::new().set_bold();
    let title = Format::new().set_bold().set_font_size(13);
    let two = Format::new().set_num_format("0.00");
    let str_of = |v: &Value| v.as_str().unwrap_or_default().to_string();
    for comp in comps {
        for round in comp["rounds"].as_array().into_iter().flatten() {
            let rows = round["rows"].as_array().cloned().unwrap_or_default();
            if rows.iter().all(|r| r["average"].is_null()) && round["status"] == "DRAFT" {
                continue;
            }
            let judges = round["judges"].as_array().cloned().unwrap_or_default();
            let (category, name, label) = (str_of(&comp["category"]), str_of(&comp["name"]), str_of(&round["label"]));
            let ws = wb.add_worksheet();
            ws.set_name(sheet_name(&format!("{category} {name} {label}"), &mut used))?;
            let heading = text(m, &["export", "title"]).replace("{competition}", &name).replace("{category}", &category).replace("{round}", &label);
            ws.write_with_format(0, 0, heading, &title)?;
            let mut head: Vec<String> = ["place", "index", "name", "school"].iter().map(|k| text(m, &["table", k])).collect();
            head.extend(judges.iter().map(|j| text(m, &["table", "judge"]).replace("{slot}", &j["slot"].to_string())));
            head.push(text(m, &["table", "average"]));
            head.push(text(m, &["table", "outcome"]));
            for (col, h) in head.iter().enumerate() {
                ws.write_with_format(2, col as u16, h, &bold)?;
            }
            for (i, r) in rows.iter().enumerate() {
                let line = 3 + i as u32;
                if let Some(place) = r["place"].as_u64() {
                    ws.write(line, 0, place as f64)?;
                }
                ws.write(line, 1, str_of(&r["indexNumber"]))?;
                ws.write(line, 2, str_of(&r["name"]))?;
                ws.write(line, 3, str_of(&r["school"]))?;
                let mut col = 4u16;
                for total in r["judgeTotals"].as_array().into_iter().flatten().chain([&r["average"]]) {
                    if let Some(n) = total.as_f64() {
                        ws.write_with_format(line, col, n, &two)?;
                    }
                    col += 1;
                }
                let outcome = if r["present"] != true {
                    "absent"
                } else if r["winner"] == true {
                    "winner"
                } else if r["advances"] == true {
                    "advances"
                } else {
                    ""
                };
                if !outcome.is_empty() {
                    ws.write(line, col, text(m, &["outcome", outcome]))?;
                }
            }
            for (col, width) in [8, 14, 28, 28].into_iter().enumerate() {
                ws.set_column_width(col as u16, width)?;
            }
            ws.set_freeze_panes(3, 0)?;
        }
    }
    if used.is_empty() {
        wb.add_worksheet().set_name(text(m, &["export", "empty"]))?;
    }
    wb.save_to_buffer()
}

async fn export(user: AuthUser, State(s): State<AppState>, jar: CookieJar, Query(q): Query<HashMap<String, String>>) -> Result<Response, ApiError> {
    static EN: &str = include_str!("../../../messages/en/results.json");
    static TA: &str = include_str!("../../../messages/ta/results.json");
    user.require(Action::DashboardView)?;
    let mut c = s.db.acquire().await?;
    let Some(edition) = current_edition(&mut c, &jar).await? else { return Ok(key_err(StatusCode::NOT_FOUND, "noEdition")) };
    let year: i32 = sqlx::query_scalar(r#"SELECT year FROM "Edition" WHERE id = $1"#).bind(&edition).fetch_one(&mut *c).await?;
    let locale = locale_of(&q, &jar);
    let all = competitions(&mut c, &edition, locale).await?;
    let wanted = q.get("competitionId").filter(|v| !v.is_empty());
    let ids: Vec<String> = all
        .iter()
        .filter_map(|v| v["id"].as_str())
        .filter(|id| wanted.is_none_or(|w| w == id))
        .map(str::to_string)
        .collect();
    if wanted.is_some() && ids.is_empty() {
        return Ok(not_found());
    }
    let mut comps = Vec::new();
    for id in &ids {
        comps.extend(results_of(&mut c, id, locale).await?);
    }
    let messages: Value = serde_json::from_str(if locale == "ta" { TA } else { EN }).expect("results.json");
    let buf = match results_workbook(&comps, &messages) {
        Ok(b) => b,
        Err(e) => {
            tracing::error!(error = %e, "results export failed");
            return Ok(key_err(StatusCode::INTERNAL_SERVER_ERROR, "exportFailed"));
        }
    };
    let suffix = wanted.map(|id| format!("-{}", &id[id.len().saturating_sub(6)..])).unwrap_or_default();
    Ok((
        [
            (header::CONTENT_TYPE, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet".to_string()),
            (header::CONTENT_DISPOSITION, format!("attachment; filename=\"results-{year}{suffix}.xlsx\"")),
            (header::CACHE_CONTROL, "no-store".to_string()),
        ],
        buf,
    )
        .into_response())
}
