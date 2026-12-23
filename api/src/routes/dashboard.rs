//! Dashboard and public board: src/server/queries/dashboard.ts + app/api/{dashboard,board}/route.ts.
use std::collections::{BTreeMap, HashMap, HashSet};

use axum::{
    Json, Router,
    extract::{Query, State},
    http::{HeaderMap, StatusCode, header},
    response::{IntoResponse, Response},
    routing::get,
};
use axum_extra::extract::cookie::CookieJar;
use chrono::{NaiveDate, NaiveDateTime, TimeZone, Utc};
use serde_json::{Value, json};
use sqlx::{PgConnection, Row};

use super::{
    AppState,
    planning::{iso, key_err, locale_of, not_found, round_label},
    seating::current_edition,
};
use crate::{
    auth::{permissions::{Action, can}, session::{self, AuthUser}},
    domain::advancement::{AdvEntry, AdvHeat, compute_advancement},
    error::ApiError,
};

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/dashboard", get(dashboard))
        .route("/api/dashboard/published-results", get(published_results))
        .route("/api/board", get(board))
        .route("/api/public/results", get(public_results))
        .route("/api/public/edition", get(public_edition))
}

fn event_tz() -> chrono_tz::Tz {
    std::env::var("TZ_EVENT").ok().and_then(|t| t.parse().ok()).unwrap_or(chrono_tz::Asia::Colombo)
}

fn local_day(t: NaiveDateTime, tz: chrono_tz::Tz) -> NaiveDate {
    tz.from_utc_datetime(&t).date_naive()
}

fn no_store(v: Value) -> Response {
    ([(header::CACHE_CONTROL, "no-store")], Json(v)).into_response()
}

/// Bilingual text; the client picks the language.
fn text(en: String, ta: Option<String>) -> Value {
    json!({ "en": en, "ta": ta })
}

/// Latest published single/final rounds with their approved winners. Scores only when asked (never for the public).
async fn published(c: &mut PgConnection, edition: &str, limit: i64, scores: bool, by_program: bool) -> Result<Vec<Value>, sqlx::Error> {
    let rounds = sqlx::query(
        r#"SELECT r.id, r."publishedAt", k.name, k."nameTa", k."sortOrder", a.name AS category, a."nameTa" AS category_ta, a."sortOrder" AS category_sort
           FROM "Round" r JOIN "Competition" k ON k.id = r."competitionId" JOIN "AgeCategory" a ON a.id = k."ageCategoryId"
           WHERE r.status::text = 'PUBLISHED' AND r.stage::text IN ('SINGLE', 'FINAL') AND a."editionId" = $1
           ORDER BY r."publishedAt" DESC NULLS LAST LIMIT $2"#,
    )
    .bind(edition)
    .bind(limit)
    .fetch_all(&mut *c)
    .await?;
    let ids: Vec<String> = rounds.iter().map(|r| r.get("id")).collect();
    let winners = sqlx::query(
        r#"SELECT s."roundId", w.place, x.average::float8 AS average, n.school, p."firstName", p."lastName", p."firstNameTa", p."lastNameTa"
           FROM "RoundSeat" s JOIN "Award" w ON w."participationId" = s."participationId"
           JOIN "Participation" q ON q.id = s."participationId" JOIN "Entry" n ON n.id = q."entryId" JOIN "Person" p ON p.id = n."personId"
           LEFT JOIN "RoundResult" x ON x."seatId" = s.id
           WHERE s."roundId" = ANY($1) ORDER BY w.place, s."seatNumber""#,
    )
    .bind(&ids)
    .fetch_all(&mut *c)
    .await?;
    let mut places: HashMap<String, Vec<Value>> = HashMap::new();
    for w in &winners {
        let (first, last): (String, String) = (w.get("firstName"), w.get("lastName"));
        let first_ta: Option<String> = w.get::<Option<String>, _>("firstNameTa").filter(|s| !s.is_empty());
        let last_ta: Option<String> = w.get::<Option<String>, _>("lastNameTa").filter(|s| !s.is_empty());
        let ta = (first_ta.is_some() || last_ta.is_some())
            .then(|| format!("{} {}", first_ta.as_deref().unwrap_or(&first), last_ta.as_deref().unwrap_or(&last)).trim().to_string());
        places.entry(w.get("roundId")).or_default().push(json!({
            "place": w.get::<i32, _>("place"),
            "name": text(format!("{first} {last}").trim().to_string(), ta),
            "school": w.get::<String, _>("school"),
            "score": if scores { w.get::<Option<f64>, _>("average") } else { None },
        }));
    }
    let mut ordered: Vec<_> = rounds.iter().collect();
    if by_program {
        ordered.sort_by_key(|r| (r.get::<i32, _>("category_sort"), r.get::<i32, _>("sortOrder")));
    }
    Ok(ordered
        .into_iter()
        .filter_map(|r| {
            let id: String = r.get("id");
            let podium = places.remove(&id)?;
            Some(json!({
                "roundId": id,
                "competition": text(r.get("name"), r.get("nameTa")),
                "category": text(r.get("category"), r.get("category_ta")),
                "publishedAt": r.get::<Option<NaiveDateTime>, _>("publishedAt").map(iso),
                "places": podium,
            }))
        })
        .collect())
}

/// The open winners page: no sign-in, no scores. Says when there is no edition or publishing is off.
async fn public_edition(State(s): State<AppState>, jar: CookieJar) -> Result<Response, ApiError> {
    let mut c = s.db.acquire().await?;
    let Some(edition) = current_edition(&mut c, &jar).await? else { return Ok(no_store(json!({ "edition": null }))) };
    let e = sqlx::query(r#"SELECT year, name, "nameTa", "logoUrl", "avatarUrl", "memorialText", "memorialTextTa" FROM "Edition" WHERE id = $1"#).bind(&edition).fetch_one(&mut *c).await?;
    Ok(no_store(json!({
        "edition": { "year": e.get::<i32, _>("year"), "name": e.get::<String, _>("name"), "nameTa": e.get::<Option<String>, _>("nameTa"), "logoUrl": e.get::<Option<String>, _>("logoUrl"),
            "memorialText": e.get::<Option<String>, _>("memorialText"), "memorialTextTa": e.get::<Option<String>, _>("memorialTextTa"), "avatarUrl": e.get::<Option<String>, _>("avatarUrl") },
    })))
}

async fn public_results(State(s): State<AppState>, jar: CookieJar) -> Result<Response, ApiError> {
    let mut c = s.db.acquire().await?;
    let Some(edition) = current_edition(&mut c, &jar).await? else {
        return Ok(no_store(json!({ "edition": null, "cards": [] })));
    };
    let e = sqlx::query(r#"SELECT year, name, "nameTa", "publicResultsEnabled" FROM "Edition" WHERE id = $1"#)
        .bind(&edition)
        .fetch_one(&mut *c)
        .await?;
    let enabled: bool = e.get("publicResultsEnabled");
    let cards = if enabled { published(&mut c, &edition, 200, false, true).await? } else { Default::default() };
    Ok(no_store(json!({
        "edition": { "year": e.get::<i32, _>("year"), "name": e.get::<String, _>("name"), "nameTa": e.get::<Option<String>, _>("nameTa"), "publicResultsEnabled": enabled },
        "cards": cards,
    })))
}

async fn published_results(user: AuthUser, State(s): State<AppState>, jar: CookieJar, Query(q): Query<HashMap<String, String>>) -> Result<Response, ApiError> {
    user.require(Action::DashboardView)?;
    let mut c = s.db.acquire().await?;
    let edition = match q.get("editionId") {
        Some(id) => id.clone(),
        None => current_edition(&mut c, &jar).await?.unwrap_or_default(),
    };
    let limit = q.get("limit").and_then(|v| v.parse::<i64>().ok()).unwrap_or(12).clamp(1, 500);
    let scores = q.get("scores").is_some_and(|v| v == "true");
    let by_program = q.get("order").is_some_and(|v| v == "program");
    Ok(Json(published(&mut c, &edition, limit, scores, by_program).await?).into_response())
}

/// Published results only, never scores. Public when the edition allows it, otherwise staff only.
async fn board(State(s): State<AppState>, headers: HeaderMap, jar: CookieJar) -> Result<Response, ApiError> {
    let mut c = s.db.acquire().await?;
    let Some(edition) = current_edition(&mut c, &jar).await? else { return Ok(key_err(StatusCode::NOT_FOUND, "noEdition")) };
    let e = sqlx::query(r#"SELECT year, name, "nameTa", venue, "logoUrl", "publicResultsEnabled" FROM "Edition" WHERE id = $1"#)
        .bind(&edition)
        .fetch_one(&mut *c)
        .await?;
    let public: bool = e.get("publicResultsEnabled");
    if !public && session::load(&headers, &s).await?.is_none() {
        return Err(ApiError::Unauthorized);
    }
    let competitions = published(&mut c, &edition, 80, false, true).await?;
    Ok(no_store(json!({
        "generatedAt": iso(Utc::now().naive_utc()),
        "tz": event_tz().name(),
        "publicResultsEnabled": public,
        "edition": {
            "year": e.get::<i32, _>("year"),
            "name": text(e.get("name"), e.get("nameTa")),
            "venue": e.get::<Option<String>, _>("venue"),
            "logoUrl": e.get::<Option<String>, _>("logoUrl"),
        },
        "competitions": competitions,
    })))
}

struct RoundInfo {
    id: String,
    competition_id: String,
    stage: String,
    sequence: i32,
    status: String,
    scheduled_at: Option<NaiveDateTime>,
    advance: i64,
    name: String,
    name_ta: Option<String>,
    category: String,
    category_ta: Option<String>,
    judges_expected: i32,
    room: Option<String>,
    capacity: i32,
    judges: i64,
    seats: i64,
    submitted: i64,
}

async fn rounds_of(c: &mut PgConnection, edition: &str) -> Result<Vec<RoundInfo>, sqlx::Error> {
    let rows = sqlx::query(
        r#"SELECT r.id, r."competitionId", r.stage::text AS stage, r.sequence, r.status::text AS status, r."scheduledAt",
                  COALESCE(r."advanceCount", k."advancePerHeat", 0)::int8 AS advance, k.name, k."nameTa", a.name AS category, a."nameTa" AS category_ta,
                  k."defaultJudges", m.name AS room, COALESCE(m.capacity, 0) AS capacity,
                  (SELECT COUNT(*) FROM "JudgeAssignment" j WHERE j."roundId" = r.id) AS judges,
                  (SELECT COUNT(*) FROM "RoundSeat" s WHERE s."roundId" = r.id) AS seats,
                  (SELECT COUNT(*) FROM "MarkSheet" t WHERE t."roundId" = r.id AND t.status::text = 'SUBMITTED') AS submitted
           FROM "Round" r JOIN "Competition" k ON k.id = r."competitionId" JOIN "AgeCategory" a ON a.id = k."ageCategoryId"
           LEFT JOIN "Room" m ON m.id = r."roomId" WHERE a."editionId" = $1 ORDER BY a."sortOrder", k."sortOrder", r.sequence"#,
    )
    .bind(edition)
    .fetch_all(c)
    .await?;
    Ok(rows
        .iter()
        .map(|r| RoundInfo {
            id: r.get("id"),
            competition_id: r.get("competitionId"),
            stage: r.get("stage"),
            sequence: r.get("sequence"),
            status: r.get("status"),
            scheduled_at: r.get("scheduledAt"),
            advance: r.get("advance"),
            name: r.get("name"),
            name_ta: r.get("nameTa"),
            category: r.get("category"),
            category_ta: r.get("category_ta"),
            judges_expected: r.get("defaultJudges"),
            room: r.get("room"),
            capacity: r.get("capacity"),
            judges: r.get("judges"),
            seats: r.get("seats"),
            submitted: r.get("submitted"),
        })
        .collect())
}

/// Registrations per local day, with gaps filled up to today and a running total.
fn over_time(created: &[NaiveDateTime], today: NaiveDate, tz: chrono_tz::Tz) -> Vec<Value> {
    let mut daily: BTreeMap<NaiveDate, i64> = BTreeMap::new();
    for t in created {
        *daily.entry(local_day(*t, tz)).or_default() += 1;
    }
    let (Some(&first), Some(&latest)) = (daily.keys().next(), daily.keys().next_back()) else { return vec![] };
    let mut total = 0;
    first
        .iter_days()
        .take_while(|d| *d <= latest.max(today))
        .map(|d| {
            let count = daily.get(&d).copied().unwrap_or(0);
            total += count;
            json!({ "date": d.to_string(), "count": count, "total": total })
        })
        .collect()
}

async fn dashboard(user: AuthUser, State(s): State<AppState>, jar: CookieJar, Query(q): Query<HashMap<String, String>>) -> Result<Response, ApiError> {
    user.require(Action::DashboardView)?;
    let mut c = s.db.acquire().await?;
    let Some(edition) = current_edition(&mut c, &jar).await? else { return Ok(key_err(StatusCode::NOT_FOUND, "noEdition")) };
    let Some(e) = sqlx::query(r#"SELECT year, name, "nameTa", "publicResultsEnabled" FROM "Edition" WHERE id = $1"#)
        .bind(&edition)
        .fetch_optional(&mut *c)
        .await?
    else {
        return Ok(not_found());
    };
    let locale = locale_of(&q, &jar);
    let tz = event_tz();
    let today = local_day(Utc::now().naive_utc(), tz);
    let can_approve = can(user.role, Action::WinnersApprove);

    let entries: Vec<(NaiveDateTime, String, bool)> = sqlx::query_as(
        r#"SELECT n."createdAt", n."ageCategoryId", EXISTS (SELECT 1 FROM "Participation" p WHERE p."entryId" = n.id AND NOT p.withdrawn)
           FROM "Entry" n WHERE n."editionId" = $1 AND n.status::text = 'REGISTERED'"#,
    )
    .bind(&edition)
    .fetch_all(&mut *c)
    .await?;
    let categories: Vec<(String, String, String, Option<String>)> =
        sqlx::query_as(r#"SELECT id, code, name, "nameTa" FROM "AgeCategory" WHERE "editionId" = $1 ORDER BY "sortOrder""#)
            .bind(&edition)
            .fetch_all(&mut *c)
            .await?;
    let (participations, competitions, judges_active): (i64, i64, i64) = sqlx::query_as(
        r#"SELECT
             (SELECT COUNT(*) FROM "Participation" p JOIN "Entry" n ON n.id = p."entryId" WHERE NOT p.withdrawn AND n."editionId" = $1 AND n.status::text = 'REGISTERED'),
             (SELECT COUNT(*) FROM "Competition" k JOIN "AgeCategory" a ON a.id = k."ageCategoryId" WHERE a."editionId" = $1),
             (SELECT COUNT(*) FROM "Judge" j WHERE j."editionId" = $1 AND EXISTS
                (SELECT 1 FROM "JudgeAssignment" x JOIN "Round" r ON r.id = x."roundId" WHERE x."judgeId" = j.id AND r.status::text = 'MARKING'))"#,
    )
    .bind(&edition)
    .fetch_one(&mut *c)
    .await?;
    let rounds = rounds_of(&mut c, &edition).await?;
    let certs: Vec<(String, i64, i64)> = sqlx::query_as(
        r#"SELECT t.kind::text, COUNT(*), COUNT(*) FILTER (WHERE t."printCount" > 0) FROM "Certificate" t
           JOIN "Entry" n ON n.id = t."entryId" WHERE n."editionId" = $1 GROUP BY t.kind"#,
    )
    .bind(&edition)
    .fetch_all(&mut *c)
    .await?;
    let live = published(&mut c, &edition, 12, true, false).await?;
    let duplicates: Vec<(String, String, NaiveDate, i64)> = sqlx::query_as(
        r#"SELECT p."firstNameNorm", p."lastNameNorm", p."dateOfBirth"::date, COUNT(*) FROM "Person" p
           WHERE EXISTS (SELECT 1 FROM "Entry" n WHERE n."personId" = p.id AND n."editionId" = $1)
           GROUP BY 1, 2, 3 HAVING COUNT(*) > 1 ORDER BY 1, 2, 3 LIMIT 8"#,
    )
    .bind(&edition)
    .fetch_all(&mut *c)
    .await?;

    let label = |r: &RoundInfo| round_label(locale, &r.stage, r.sequence);
    let row_head = |r: &RoundInfo| {
        json!({
            "competition": text(r.name.clone(), r.name_ta.clone()),
            "category": text(r.category.clone(), r.category_ta.clone()),
            "label": label(r),
        })
    };
    let round_name = |r: &RoundInfo| format!("{} · {}", r.name, label(r));

    let stage_order = |status: &str| ["MARKING", "SEATED", "LOCKED"].iter().position(|s| *s == status);
    let mut marking: Vec<(usize, &RoundInfo)> = rounds.iter().filter_map(|r| stage_order(&r.status).map(|o| (o, r))).collect();
    marking.sort_by_key(|(o, r)| (*o, r.scheduled_at.is_none(), r.scheduled_at));
    let marking: Vec<Value> = marking
        .into_iter()
        .take(40)
        .map(|(_, r)| {
            let mut v = row_head(r);
            v["id"] = json!(r.id);
            v["status"] = json!(r.status);
            v["room"] = json!(r.room);
            v["scheduledAt"] = json!(r.scheduled_at.map(iso));
            v["judgesAssigned"] = json!(r.judges);
            v["judgesExpected"] = json!(r.judges_expected);
            v["submitted"] = json!(r.submitted);
            v["seats"] = json!(r.seats);
            v
        })
        .collect();

    let mut alerts = Vec::new();
    let mut alert = |kind: &str, href: &str, items: Vec<Value>| {
        if !items.is_empty() {
            alerts.push(json!({ "kind": kind, "href": href, "items": items }));
        }
    };
    let item = |key: &str, label: String, values: Value| json!({ "key": key, "label": label, "values": values });
    alert(
        "missingJudges",
        "/competition/judges",
        rounds
            .iter()
            .filter(|r| matches!(r.status.as_str(), "SEATED" | "MARKING") && r.judges < i64::from(r.judges_expected))
            .map(|r| item(&r.id, round_name(r), json!({ "assigned": r.judges, "expected": r.judges_expected })))
            .collect(),
    );
    alert(
        "overCapacity",
        "/competition/seating",
        rounds
            .iter()
            .filter(|r| r.room.is_some() && !matches!(r.status.as_str(), "PUBLISHED" | "LOCKED") && r.seats > i64::from(r.capacity))
            .map(|r| item(&r.id, round_name(r), json!({ "seats": r.seats, "room": r.room, "capacity": r.capacity })))
            .collect(),
    );
    // Ties at the cut-off: locked heats where the advance count splits equal scores.
    let mut heats = Vec::new();
    for r in rounds.iter().filter(|r| r.stage == "HEAT" && r.status == "LOCKED" && r.advance != 0) {
        let seats: Vec<(String, String, Option<f64>)> = sqlx::query_as(
            r#"SELECT s.id, s.attendance::text, x.average::float8 FROM "RoundSeat" s LEFT JOIN "RoundResult" x ON x."seatId" = s.id
               WHERE s."roundId" = $1 ORDER BY s."seatNumber""#,
        )
        .bind(&r.id)
        .fetch_all(&mut *c)
        .await?;
        let entries = seats.into_iter().map(|(id, att, score)| AdvEntry { id, score, present: att == "PRESENT" }).collect();
        heats.push(AdvHeat { heat: r.id.clone(), entries, advance_count: Some(r.advance) });
    }
    alert(
        "ties",
        "/competition/rounds",
        compute_advancement(&heats, 0)
            .notices
            .iter()
            .filter_map(|n| {
                let r = rounds.iter().find(|r| r.id == n.heat)?;
                Some(item(&r.id, round_name(r), json!({ "extra": n.extra, "score": format!("{:.2}", n.score) })))
            })
            .collect(),
    );
    alert(
        "duplicates",
        "/registration/people",
        duplicates
            .iter()
            .map(|(f, l, dob, n)| item(&format!("{f}|{l}|{dob}T00:00:00.000Z"), format!("{f} {l}"), json!({ "count": n })))
            .collect(),
    );

    let finals: Vec<&RoundInfo> = rounds.iter().filter(|r| r.stage == "SINGLE" || r.stage == "FINAL").collect();
    let distinct = |it: &mut dyn Iterator<Item = &str>| it.collect::<HashSet<_>>().len();
    let with_rounds = distinct(&mut rounds.iter().map(|r| r.competition_id.as_str()));
    let planned = distinct(&mut rounds.iter().filter(|r| r.status != "DRAFT").map(|r| r.competition_id.as_str()));
    let decided = distinct(&mut finals.iter().filter(|r| r.status == "PUBLISHED").map(|r| r.competition_id.as_str()));
    let locked = rounds.iter().filter(|r| r.status == "LOCKED" || r.status == "PUBLISHED").count();
    let cert = |kind: &str| certs.iter().find(|c| c.0 == kind).map(|c| (c.1, c.2)).unwrap_or((0, 0));
    let awaiting: Vec<Value> = finals
        .iter()
        .filter(|r| can_approve && r.status == "LOCKED")
        .map(|r| {
            let mut v = row_head(r);
            v["roundId"] = json!(r.id);
            v["participants"] = json!(r.seats);
            v
        })
        .collect();

    let certificates: Vec<Value> = ["WINNER", "PARTICIPATION"]
        .iter()
        .map(|k| {
            let (generated, printed) = cert(k);
            json!({ "kind": k, "generated": generated, "printed": printed })
        })
        .collect();

    Ok(no_store(json!({
        "generatedAt": iso(Utc::now().naive_utc()),
        "tz": tz.name(),
        "canApprove": can_approve,
        "edition": {
            "id": edition,
            "year": e.get::<i32, _>("year"),
            "name": text(e.get("name"), e.get("nameTa")),
            "publicResultsEnabled": e.get::<bool, _>("publicResultsEnabled"),
        },
        "stats": {
            "registered": entries.len(),
            "registeredToday": entries.iter().filter(|x| local_day(x.0, tz) == today).count(),
            "participations": participations,
            "competitions": competitions,
            "judgesActive": judges_active,
        },
        "pipeline": {
            "registration": { "done": entries.iter().filter(|x| x.2).count(), "total": entries.len() },
            "planning": { "done": planned, "total": competitions },
            "marking": { "done": locked, "total": rounds.len() },
            "results": { "done": decided, "total": with_rounds },
            "certificates": { "done": certs.iter().map(|c| c.2).sum::<i64>(), "total": certs.iter().map(|c| c.1).sum::<i64>() },
        },
        "live": live,
        "awaiting": awaiting,
        "marking": marking,
        "charts": {
            "perCategory": categories.iter().map(|(id, code, name, ta)| json!({
                "code": code, "name": text(name.clone(), ta.clone()), "count": entries.iter().filter(|x| &x.1 == id).count(),
            })).collect::<Vec<_>>(),
            "overTime": over_time(&entries.iter().map(|x| x.0).collect::<Vec<_>>(), today, tz),
        },
        "certificates": certificates,
        "alerts": alerts,
    })))
}
