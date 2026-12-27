//! Timetable: room blocked times, clash warnings, waiting score and the draft generator.
//! Moving one round by hand stays `seating/set-round-schedule`; read `timetable/get` afterwards for warnings.
use std::{
    collections::{HashMap, HashSet},
    time::{Duration, Instant},
};

use axum::{
    Json, Router,
    body::Bytes,
    extract::{Query, State},
    response::{IntoResponse, Response},
    routing::{get, post},
};
use axum_extra::extract::cookie::CookieJar;
use chrono::{DateTime, NaiveDateTime, TimeZone};
use serde::Deserialize;
use serde_json::{Value, json};
use sqlx::{PgConnection, Row};

use super::{
    AppState,
    guard::csrf_guarded,
    planning::{actor, invalid, iso, locale_of, localized, not_found, round_label},
    seating::{current_edition, zoned_to_utc},
};
use crate::{
    audit::{self, AuditEntry},
    auth::{permissions::Action, session::AuthUser},
    domain::timetable::{Item, Problem, Room, Schedule, Warning, check, generate, round_minutes, waiting},
    error::ApiError,
    http::{new_id, ok_id},
};

/// How long the generator keeps looking for a better timetable.
const SEARCH: Duration = Duration::from_secs(5);

pub fn routes() -> Router<AppState> {
    csrf_guarded(
        Router::new()
            .route("/api/timetable/get", get(timetable))
            .route("/api/timetable/add-room-block", post(add_block))
            .route("/api/timetable/delete-room-block", post(delete_block))
            .route("/api/timetable/generate", post(generate_draft))
            .route("/api/timetable/set-day-plan", post(set_day_plan))
            .route("/api/timetable/event-times", get(event_times))
            .route("/api/timetable/set-event-times", post(set_event_times)),
    )
}

/// A stored UTC time as local wall-clock minutes (what the domain works in).
fn local_minutes(t: NaiveDateTime) -> i64 {
    let tz: chrono_tz::Tz = std::env::var("TZ_EVENT").ok().and_then(|t| t.parse().ok()).unwrap_or(chrono_tz::Asia::Colombo);
    tz.from_utc_datetime(&t).naive_local().and_utc().timestamp().div_euclid(60)
}

/// Local wall-clock minutes back to the stored UTC time.
fn utc_of(minutes: i64) -> Option<NaiveDateTime> {
    zoned_to_utc(&DateTime::from_timestamp(minutes * 60, 0)?.naive_utc().format("%Y-%m-%dT%H:%M").to_string())
}

#[derive(Deserialize, serde::Serialize, Clone)]
struct Break {
    name: String,
    start: String,
    end: String,
}

/// Daily opening hours and the breaks within them, the same for every day.
#[derive(Deserialize, serde::Serialize, Clone)]
struct DayPlan {
    start: String,
    end: String,
    breaks: Vec<Break>,
}

impl Default for DayPlan {
    fn default() -> Self {
        Self { start: "08:00".into(), end: "17:00".into(), breaks: vec![] }
    }
}

fn minute_of_day(t: &str) -> Option<i64> {
    let (h, m) = t.split_once(':')?;
    let (h, m): (i64, i64) = (h.parse().ok()?, m.parse().ok()?);
    ((0..24).contains(&h) && (0..60).contains(&m)).then_some(h * 60 + m)
}

fn span_of(start: &str, end: &str) -> Option<(i64, i64)> {
    minute_of_day(start).zip(minute_of_day(end)).filter(|(a, b)| a < b)
}

struct RoundMeta {
    id: String,
    competition_id: String,
    competition: String,
    category: String,
    label: String,
    status: String,
    /// seats not assigned yet, so who takes part is an upper estimate
    estimated: bool,
}

impl RoundMeta {
    fn movable(&self) -> bool {
        matches!(self.status.as_str(), "DRAFT" | "SEATED")
    }
}

struct Loaded {
    problem: Problem,
    rounds: Vec<RoundMeta>,
    /// current (room index, start)
    current: Schedule,
    rooms: Vec<Value>,
    room_ids: Vec<String>,
    /// age category per child
    child_category: Vec<String>,
    categories: Vec<(String, String)>,
    day_plan: DayPlan,
}

async fn load(c: &mut PgConnection, edition: &str, locale: &str) -> Result<Loaded, sqlx::Error> {
    let room_rows = sqlx::query(r#"SELECT id, name, building, capacity FROM "Room" WHERE "editionId" = $1 ORDER BY name, id"#)
        .bind(edition)
        .fetch_all(&mut *c)
        .await?;
    let blocks: Vec<(String, String, NaiveDateTime, NaiveDateTime, Option<String>)> = sqlx::query_as(
        r#"SELECT b.id, b."roomId", b."startsAt", b."endsAt", b.note FROM "RoomBlock" b JOIN "Room" r ON r.id = b."roomId"
           WHERE r."editionId" = $1 ORDER BY b."startsAt""#,
    )
    .bind(edition)
    .fetch_all(&mut *c)
    .await?;
    let mut rooms = Vec::new();
    let mut room_ids = Vec::new();
    let mut domain_rooms = Vec::new();
    for r in &room_rows {
        let id: String = r.get("id");
        let own = blocks.iter().filter(|b| b.1 == id);
        domain_rooms.push(Room { capacity: r.get::<i32, _>("capacity").into(), blocked: own.clone().map(|b| (local_minutes(b.2), local_minutes(b.3))).collect() });
        rooms.push(json!({
            "id": id, "name": r.get::<String, _>("name"), "building": r.get::<Option<String>, _>("building"), "capacity": r.get::<i32, _>("capacity"),
            "blocks": own.map(|b| json!({ "id": b.0, "startsAt": iso(b.2), "endsAt": iso(b.3), "note": b.4 })).collect::<Vec<_>>(),
        }));
        room_ids.push(id);
    }

    let categories: Vec<(String, String)> = sqlx::query_as::<_, (String, String, Option<String>)>(
        r#"SELECT id, name, "nameTa" FROM "AgeCategory" WHERE "editionId" = $1 ORDER BY "sortOrder""#,
    )
    .bind(edition)
    .fetch_all(&mut *c)
    .await?
    .into_iter()
    .map(|(id, en, ta)| (id, localized(locale, en, ta)))
    .collect();

    // (competition, person, age category) of everyone registered
    let entrants: Vec<(String, String, String)> = sqlx::query_as(
        r#"SELECT q."competitionId", n."personId", n."ageCategoryId" FROM "Participation" q JOIN "Entry" n ON n.id = q."entryId"
           WHERE n."editionId" = $1 AND n.status::text = 'REGISTERED' AND NOT q.withdrawn ORDER BY n."indexSeq", n.id"#,
    )
    .bind(edition)
    .fetch_all(&mut *c)
    .await?;
    let seats: Vec<(String, String)> = sqlx::query_as(
        r#"SELECT s."roundId", n."personId" FROM "RoundSeat" s JOIN "Participation" q ON q.id = s."participationId" JOIN "Entry" n ON n.id = q."entryId"
           WHERE n."editionId" = $1 AND n.status::text = 'REGISTERED' AND NOT q.withdrawn ORDER BY s."roundId", s."seatNumber""#,
    )
    .bind(edition)
    .fetch_all(&mut *c)
    .await?;
    let judges: Vec<(String, String)> = sqlx::query_as(
        r#"SELECT x."roundId", x."judgeId" FROM "JudgeAssignment" x JOIN "Judge" j ON j.id = x."judgeId" WHERE j."editionId" = $1"#,
    )
    .bind(edition)
    .fetch_all(&mut *c)
    .await?;
    let rows = sqlx::query(
        r#"SELECT r.id, r.stage::text AS stage, r.sequence, r.status::text AS status, r."roomId", r."scheduledAt", r."durationMinutes",
                  r."advanceCount", k."advancePerHeat", k."roomIds", k."sitTogether", k.code, k.id AS competition_id, k.name, k."nameTa", a.name AS category, a."nameTa" AS category_ta
           FROM "Round" r JOIN "Competition" k ON k.id = r."competitionId" JOIN "AgeCategory" a ON a.id = k."ageCategoryId"
           WHERE a."editionId" = $1 ORDER BY a."sortOrder", k."sortOrder", k.id, r.sequence"#,
    )
    .bind(edition)
    .fetch_all(&mut *c)
    .await?;

    let mut child_of: HashMap<String, usize> = HashMap::new();
    let mut child_category = Vec::new();
    let mut in_competition: HashMap<&str, Vec<usize>> = HashMap::new();
    for (competition, person, category) in &entrants {
        let next = child_of.len();
        let child = *child_of.entry(person.clone()).or_insert_with(|| {
            child_category.push(category.clone());
            next
        });
        in_competition.entry(competition).or_default().push(child);
    }
    let mut seated: HashMap<&str, Vec<usize>> = HashMap::new();
    for (round, person) in &seats {
        if let Some(&child) = child_of.get(person) {
            seated.entry(round).or_default().push(child);
        }
    }
    let mut judge_of: HashMap<&str, usize> = HashMap::new();
    let mut panel: HashMap<&str, Vec<usize>> = HashMap::new();
    for (round, judge) in &judges {
        let next = judge_of.len();
        panel.entry(round).or_default().push(*judge_of.entry(judge).or_insert(next));
    }

    // (item indices, heat advance total) of each competition's heats
    let mut heats: HashMap<String, (Vec<usize>, Option<i64>)> = HashMap::new();
    let mut competition_index: HashMap<String, usize> = HashMap::new();
    // (event code, is a heat) of events whose age groups sit together
    let mut sittings: HashMap<(String, bool), usize> = HashMap::new();
    let mut items = Vec::new();
    let mut rounds = Vec::new();
    let mut current = Vec::new();
    for r in &rows {
        let id: String = r.get("id");
        let competition: String = r.get("competition_id");
        let stage: String = r.get("stage");
        let everyone = in_competition.get(competition.as_str()).cloned().unwrap_or_default();
        let taken = seated.get(id.as_str()).cloned();
        let estimated = taken.is_none();
        let heat_count = rows.iter().filter(|x| x.get::<String, _>("competition_id") == competition && x.get::<String, _>("stage") == "HEAT").count().max(1);
        let people = taken.unwrap_or_else(|| everyone.clone());
        let mut size = people.len();
        let mut after = Vec::new();
        match stage.as_str() {
            "HEAT" if estimated => size = everyone.len().div_ceil(heat_count),
            "FINAL" => {
                if let Some((list, finalists)) = heats.get(&competition) {
                    after = list.clone();
                    if let (true, Some(n)) = (estimated, finalists) {
                        size = size.min(*n as usize);
                    }
                }
            }
            _ => {}
        }
        // Who reaches a final is not known yet, so it blocks no child; clashes show once they are confirmed.
        let people = if stage == "FINAL" && estimated { Vec::new() } else { people };
        if stage == "HEAT" {
            let advance = r.get::<Option<i32>, _>("advanceCount").or_else(|| r.get("advancePerHeat"));
            let entry = heats.entry(competition.clone()).or_insert((vec![], Some(0)));
            entry.0.push(items.len());
            entry.1 = entry.1.zip(advance).map(|(total, n)| total + i64::from(n));
        }
        let next = competition_index.len();
        let competition_id = competition.clone();
        let group = *competition_index.entry(competition).or_insert(next);
        let start: Option<NaiveDateTime> = r.get("scheduledAt");
        let room = r.get::<Option<String>, _>("roomId").and_then(|room| room_ids.iter().position(|x| *x == room));
        current.push(room.zip(start.map(local_minutes)));
        items.push(Item {
            duration: r.get::<i32, _>("durationMinutes").into(),
            size: size as i64,
            people,
            judges: panel.get(id.as_str()).cloned().unwrap_or_default(),
            heats_of: (stage == "HEAT").then_some(group),
            sitting: r.get::<bool, _>("sitTogether").then(|| {
                let next = sittings.len();
                *sittings.entry((r.get("code"), stage == "HEAT")).or_insert(next)
            }),
            after,
            rooms: r.get::<Vec<String>, _>("roomIds").iter().filter_map(|x| room_ids.iter().position(|id| id == x)).collect(),
            fixed: None,
        });
        rounds.push(RoundMeta {
            id,
            competition_id,
            competition: localized(locale, r.get("name"), r.get("nameTa")),
            category: localized(locale, r.get("category"), r.get("category_ta")),
            label: round_label(locale, &stage, r.get("sequence")),
            status: r.get("status"),
            estimated,
        });
    }
    let weights = vec![1.0; child_category.len()];
    let saved: Option<Value> = sqlx::query_scalar(r#"SELECT "dayPlan" FROM "Edition" WHERE id = $1"#).bind(edition).fetch_optional(&mut *c).await?.flatten();
    let day_plan: DayPlan = saved.and_then(|v| serde_json::from_value(v).ok()).unwrap_or_default();
    let breaks = day_plan.breaks.iter().filter_map(|b| span_of(&b.start, &b.end)).collect();
    let problem = Problem { rooms: domain_rooms, items, weights, days: vec![], gap: 0, breaks };
    Ok(Loaded { problem, rounds, current, rooms, room_ids, child_category, categories, day_plan })
}

fn warning_json(w: &Warning, rounds: &[RoundMeta]) -> Value {
    let id = |i: &usize| rounds[*i].id.clone();
    match w {
        Warning::Capacity { item } => json!({ "type": "capacity", "roundId": id(item) }),
        Warning::WrongRoom { item } => json!({ "type": "wrongRoom", "roundId": id(item) }),
        Warning::OverBreak { item } => json!({ "type": "overBreak", "roundId": id(item) }),
        Warning::Blocked { item } => json!({ "type": "blocked", "roundId": id(item) }),
        Warning::OutsideHours { item } => json!({ "type": "outsideHours", "roundId": id(item) }),
        Warning::RoomClash { a, b } => json!({ "type": "roomClash", "roundId": id(a), "otherRoundId": id(b) }),
        Warning::ChildClash { a, b, children } => json!({ "type": "childClash", "roundId": id(a), "otherRoundId": id(b), "children": children }),
        Warning::JudgeClash { a, b } => json!({ "type": "judgeClash", "roundId": id(a), "otherRoundId": id(b) }),
        Warning::HeatsApart { a, b } => json!({ "type": "heatsApart", "roundId": id(a), "otherRoundId": id(b) }),
        Warning::BeforeHeats { item, heat } => json!({ "type": "beforeHeats", "roundId": id(item), "otherRoundId": id(heat) }),
    }
}

fn view(l: &Loaded, schedule: &Schedule) -> Value {
    let rounds: Vec<Value> = l
        .rounds
        .iter()
        .zip(&l.problem.items)
        .zip(schedule)
        .map(|((r, item), place)| {
            json!({
                "id": r.id, "competition": r.competition, "category": r.category, "label": r.label, "status": r.status,
                "movable": r.movable(), "estimated": r.estimated,
                "allowedRoomIds": item.rooms.iter().map(|&i| &l.room_ids[i]).collect::<Vec<_>>(), "participants": item.size, "durationMinutes": item.duration,
                "roomId": place.map(|p| &l.room_ids[p.0]),
                "startsAt": place.and_then(|p| utc_of(p.1)).map(iso),
            })
        })
        .collect();
    let w = waiting(&l.problem, schedule);
    let by_category: Vec<Value> = l
        .categories
        .iter()
        .map(|(id, name)| {
            let minutes: Vec<i64> = w.per_child.iter().zip(&l.child_category).filter(|(_, c)| *c == id).map(|(m, _)| *m).collect();
            let total: i64 = minutes.iter().sum();
            json!({ "id": id, "name": name, "children": minutes.len(), "totalMinutes": total, "averageMinutes": total / (minutes.len().max(1) as i64), "longestMinutes": minutes.iter().max().copied().unwrap_or(0) })
        })
        .collect();
    json!({
        "rooms": l.rooms,
        "rounds": rounds,
        "dayPlan": l.day_plan,
        "warnings": check(&l.problem, schedule).iter().map(|x| warning_json(x, &l.rounds)).collect::<Vec<_>>(),
        "waiting": { "totalMinutes": w.per_child.iter().sum::<i64>(), "childrenWaiting": w.per_child.iter().filter(|m| **m > 0).count(), "byCategory": by_category },
    })
}

async fn timetable(user: AuthUser, State(s): State<AppState>, jar: CookieJar, Query(q): Query<HashMap<String, String>>) -> Result<Response, ApiError> {
    let mut c = s.db.acquire().await?;
    let edition = match q.get("editionId") {
        Some(id) => id.clone(),
        None => current_edition(&mut c, &jar).await?.unwrap_or_default(),
    };
    super::planning::ensure_rounds(&s.db, &edition, &user).await?;
    let l = load(&mut c, &edition, locale_of(&q, &jar)).await?;
    Ok(Json(view(&l, &l.current)).into_response())
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Block {
    room_id: String,
    /// local "YYYY-MM-DDTHH:mm"
    starts_at: String,
    ends_at: String,
    #[serde(default)]
    note: String,
}

async fn add_block(user: AuthUser, State(s): State<AppState>, jar: CookieJar, body: Bytes) -> Result<Response, ApiError> {
    user.require(Action::PlanningManage)?;
    let Ok(b) = serde_json::from_slice::<Block>(&body) else { return Ok(invalid()) };
    let note = b.note.trim();
    let (Some(start), Some(end)) = (zoned_to_utc(&b.starts_at), zoned_to_utc(&b.ends_at)) else { return Ok(invalid()) };
    if end <= start || note.encode_utf16().count() > 120 {
        return Ok(invalid());
    }
    let mut tx = s.db.begin().await?;
    let Some(edition) = current_edition(&mut tx, &jar).await? else { return Ok(not_found()) };
    let room: Option<String> = sqlx::query_scalar(r#"SELECT id FROM "Room" WHERE id = $1 AND "editionId" = $2"#)
        .bind(&b.room_id)
        .bind(&edition)
        .fetch_optional(&mut *tx)
        .await?;
    if room.is_none() {
        return Ok(not_found());
    }
    let id = new_id();
    sqlx::query(r#"INSERT INTO "RoomBlock" (id, "roomId", "startsAt", "endsAt", note) VALUES ($1, $2, $3, $4, $5)"#)
        .bind(&id)
        .bind(&b.room_id)
        .bind(start)
        .bind(end)
        .bind((!note.is_empty()).then_some(note))
        .execute(&mut *tx)
        .await?;
    let after = json!({ "roomId": b.room_id, "startsAt": iso(start), "endsAt": iso(end), "note": note });
    audit::write(&mut tx, AuditEntry { actor: actor(&user), action: "room.block", entity_type: "RoomBlock", entity_id: &id, edition_id: Some(&edition), before: None, after: Some(after), reason: None, ip: None }).await?;
    tx.commit().await?;
    Ok(ok_id(&id).into_response())
}

async fn delete_block(user: AuthUser, State(s): State<AppState>, jar: CookieJar, body: Bytes) -> Result<Response, ApiError> {
    user.require(Action::PlanningManage)?;
    let body: Value = serde_json::from_slice(&body).unwrap_or_default();
    let Some(id) = body["id"].as_str().filter(|v| !v.is_empty()) else { return Ok(invalid()) };
    let mut tx = s.db.begin().await?;
    let Some(edition) = current_edition(&mut tx, &jar).await? else { return Ok(not_found()) };
    let deleted: Option<String> = sqlx::query_scalar(
        r#"DELETE FROM "RoomBlock" b USING "Room" r WHERE r.id = b."roomId" AND b.id = $1 AND r."editionId" = $2 RETURNING b."roomId""#,
    )
    .bind(id)
    .bind(&edition)
    .fetch_optional(&mut *tx)
    .await?;
    let Some(room) = deleted else { return Ok(not_found()) };
    audit::write(&mut tx, AuditEntry { actor: actor(&user), action: "room.unblock", entity_type: "RoomBlock", entity_id: id, edition_id: Some(&edition), before: Some(json!({ "roomId": room })), after: None, reason: None, ip: None }).await?;
    tx.commit().await?;
    Ok(Json(json!({ "ok": true })).into_response())
}

/// Writes the length of every not-yet-started round of an event that has a time set.
pub(super) async fn apply_times(c: &mut PgConnection, edition: &str) -> Result<(), sqlx::Error> {
    let times: HashMap<String, (i32, bool)> = sqlx::query_as::<_, (String, i32, bool)>(
        r#"SELECT k.id, k."timeMinutes", k."timePerChild" FROM "Competition" k JOIN "AgeCategory" a ON a.id = k."ageCategoryId"
           WHERE a."editionId" = $1 AND k."timeMinutes" IS NOT NULL"#,
    )
    .bind(edition)
    .fetch_all(&mut *c)
    .await?
    .into_iter()
    .map(|(id, minutes, per_child)| (id, (minutes, per_child)))
    .collect();
    if times.is_empty() {
        return Ok(());
    }
    let l = load(c, edition, "en").await?;
    for (round, item) in l.rounds.iter().zip(&l.problem.items) {
        if let (true, Some(&(minutes, per_child))) = (round.movable(), times.get(&round.competition_id)) {
            sqlx::query(r#"UPDATE "Round" SET "durationMinutes" = $2 WHERE id = $1"#)
                .bind(&round.id)
                .bind(round_minutes(minutes.into(), per_child, item.size) as i32)
                .execute(&mut *c)
                .await?;
        }
    }
    Ok(())
}

/// Every event with its time and the size of its largest round (all entrants when no round is planned).
async fn event_times(_user: AuthUser, State(s): State<AppState>, jar: CookieJar, Query(q): Query<HashMap<String, String>>) -> Result<Response, ApiError> {
    let mut c = s.db.acquire().await?;
    let edition = match q.get("editionId") {
        Some(id) => id.clone(),
        None => current_edition(&mut c, &jar).await?.unwrap_or_default(),
    };
    let locale = locale_of(&q, &jar);
    let l = load(&mut c, &edition, locale).await?;
    let rows = sqlx::query(
        r#"SELECT k.id, k.name, k."nameTa", a.name AS category, a."nameTa" AS category_ta, k."timeMinutes", k."timePerChild", k."roomIds",
                  (SELECT COUNT(*) FROM "Participation" q JOIN "Entry" n ON n.id = q."entryId"
                    WHERE q."competitionId" = k.id AND n.status::text = 'REGISTERED' AND NOT q.withdrawn) AS entrants
           FROM "Competition" k JOIN "AgeCategory" a ON a.id = k."ageCategoryId"
           WHERE a."editionId" = $1 ORDER BY a."sortOrder", k."sortOrder", k.id"#,
    )
    .bind(&edition)
    .fetch_all(&mut *c)
    .await?;
    let events: Vec<Value> = rows
        .iter()
        .map(|r| {
            let id: String = r.get("id");
            let largest = l.rounds.iter().zip(&l.problem.items).filter(|(x, _)| x.competition_id == id).map(|(_, i)| i.size).max();
            json!({
                "id": id, "name": localized(locale, r.get("name"), r.get("nameTa")), "category": localized(locale, r.get("category"), r.get("category_ta")),
                "minutes": r.get::<Option<i32>, _>("timeMinutes"), "perChild": r.get::<bool, _>("timePerChild"),
                "children": largest.unwrap_or_else(|| r.get("entrants")),
                "roomIds": r.get::<Vec<String>, _>("roomIds"),
            })
        })
        .collect();
    Ok(Json(json!({ "events": events, "rooms": l.rooms })).into_response())
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct TimeItem {
    competition_id: String,
    minutes: Option<i32>,
    per_child: bool,
    /// absent = leave the rooms as they are
    room_ids: Option<Vec<String>>,
}

#[derive(Deserialize)]
struct Times {
    items: Vec<TimeItem>,
}

async fn set_event_times(user: AuthUser, State(s): State<AppState>, jar: CookieJar, body: Bytes) -> Result<Response, ApiError> {
    user.require(Action::PlanningManage)?;
    let Ok(t) = serde_json::from_slice::<Times>(&body) else { return Ok(invalid()) };
    if t.items.is_empty() || t.items.len() > 500 || t.items.iter().any(|i| i.minutes.is_some_and(|m| !(1..=480).contains(&m))) {
        return Ok(invalid());
    }
    let mut tx = s.db.begin().await?;
    let Some(edition) = current_edition(&mut tx, &jar).await? else { return Ok(not_found()) };
    for i in &t.items {
        let done = sqlx::query(
            r#"UPDATE "Competition" k SET "timeMinutes" = COALESCE($3, 120), "timePerChild" = $4 FROM "AgeCategory" a
               WHERE a.id = k."ageCategoryId" AND k.id = $1 AND a."editionId" = $2"#,
        )
        .bind(&i.competition_id)
        .bind(&edition)
        .bind(i.minutes)
        .bind(i.per_child)
        .execute(&mut *tx)
        .await?;
        if done.rows_affected() == 0 {
            return Ok(not_found());
        }
        if let Some(rooms) = &i.room_ids {
            // only rooms of this edition are kept
            sqlx::query(r#"UPDATE "Competition" SET "roomIds" = ARRAY(SELECT id FROM "Room" WHERE "editionId" = $2 AND id = ANY($3)) WHERE id = $1"#)
                .bind(&i.competition_id)
                .bind(&edition)
                .bind(rooms)
                .execute(&mut *tx)
                .await?;
        }
        let after = json!({ "timeMinutes": i.minutes, "timePerChild": i.per_child, "roomIds": i.room_ids });
        audit::write(&mut tx, AuditEntry { actor: actor(&user), action: "competition.time", entity_type: "Competition", entity_id: &i.competition_id, edition_id: Some(&edition), before: None, after: Some(after), reason: None, ip: None }).await?;
    }
    apply_times(&mut tx, &edition).await?;
    tx.commit().await?;
    Ok(Json(json!({ "ok": true })).into_response())
}

async fn set_day_plan(user: AuthUser, State(s): State<AppState>, jar: CookieJar, body: Bytes) -> Result<Response, ApiError> {
    user.require(Action::PlanningManage)?;
    let Ok(mut plan) = serde_json::from_slice::<DayPlan>(&body) else { return Ok(invalid()) };
    let ok = span_of(&plan.start, &plan.end).is_some()
        && plan.breaks.len() <= 10
        && plan.breaks.iter().all(|b| span_of(&b.start, &b.end).is_some() && b.name.encode_utf16().count() <= 40);
    if !ok {
        return Ok(invalid());
    }
    plan.breaks.sort_by(|a, b| a.start.cmp(&b.start));
    let mut tx = s.db.begin().await?;
    let Some(edition) = current_edition(&mut tx, &jar).await? else { return Ok(not_found()) };
    let value = json!(plan);
    sqlx::query(r#"UPDATE "Edition" SET "dayPlan" = $2 WHERE id = $1"#).bind(&edition).bind(&value).execute(&mut *tx).await?;
    audit::write(&mut tx, AuditEntry { actor: actor(&user), action: "timetable.dayPlan", entity_type: "Edition", entity_id: &edition, edition_id: Some(&edition), before: None, after: Some(value), reason: None, ip: None }).await?;
    tx.commit().await?;
    Ok(Json(json!({ "ok": true })).into_response())
}

#[derive(Deserialize)]
struct Day {
    date: String,
    start: String,
    end: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Generate {
    days: Vec<Day>,
    /// age category ids whose waiting matters most, most important first
    #[serde(default)]
    priority_category_ids: Vec<String>,
    #[serde(default)]
    gap_minutes: i64,
    /// false = preview only
    #[serde(default)]
    apply: bool,
}

/// Opening hours in local wall-clock minutes, in time order.
fn opening_hours(days: &[Day]) -> Option<Vec<(i64, i64)>> {
    let at = |date: &str, time: &str| zoned_to_utc(&format!("{date}T{time}")).map(local_minutes);
    let mut out = days.iter().map(|d| at(&d.date, &d.start).zip(at(&d.date, &d.end)).filter(|(a, b)| a < b)).collect::<Option<Vec<_>>>()?;
    out.sort();
    let apart = out.windows(2).all(|w| w[0].1 <= w[1].0);
    (!out.is_empty() && out.len() <= 14 && apart).then_some(out)
}

async fn generate_draft(user: AuthUser, State(s): State<AppState>, jar: CookieJar, Query(q): Query<HashMap<String, String>>, body: Bytes) -> Result<Response, ApiError> {
    user.require(Action::PlanningManage)?;
    let Ok(g) = serde_json::from_slice::<Generate>(&body) else { return Ok(invalid()) };
    let Some(days) = opening_hours(&g.days) else { return Ok(invalid()) };
    if !(0..=240).contains(&g.gap_minutes) {
        return Ok(invalid());
    }
    let locale = locale_of(&q, &jar);
    let (edition, mut l) = {
        let mut c = s.db.acquire().await?;
        let Some(edition) = current_edition(&mut c, &jar).await? else { return Ok(not_found()) };
        // children may have registered since the times were set
        if g.apply {
            apply_times(&mut c, &edition).await?;
        }
        let l = load(&mut c, &edition, locale).await?;
        (edition, l)
    };
    l.problem.days = days;
    l.problem.gap = g.gap_minutes;
    let priority: HashSet<&str> = g.priority_category_ids.iter().map(String::as_str).collect();
    if !priority.iter().all(|p| l.categories.iter().any(|c| c.0 == *p)) {
        return Ok(invalid());
    }
    let n = g.priority_category_ids.len();
    for (weight, category) in l.problem.weights.iter_mut().zip(&l.child_category) {
        // Listed groups count for more, earlier ones most.
        if let Some(i) = g.priority_category_ids.iter().position(|p| p == category) {
            *weight = 2.0 + 2.0 * (n - i) as f64;
        }
    }
    // Rounds that have started keep their place; finished ones without a time are left out of the search.
    let movable: Vec<usize> = (0..l.rounds.len()).filter(|&i| l.rounds[i].movable()).collect();
    for i in 0..l.rounds.len() {
        if !l.rounds[i].movable() {
            l.problem.items[i].fixed = l.current[i];
        }
    }
    let mut search = l.problem.clone();
    let kept: Vec<usize> = (0..l.rounds.len()).filter(|&i| l.rounds[i].movable() || l.current[i].is_some()).collect();
    search.items = kept
        .iter()
        .map(|&i| {
            let mut item = l.problem.items[i].clone();
            item.after = item.after.iter().filter_map(|h| kept.iter().position(|&k| k == *h)).collect();
            item
        })
        .collect();
    let found = tokio::task::spawn_blocking(move || {
        let deadline = Instant::now() + SEARCH;
        generate(&search, 1, |_| Instant::now() < deadline)
    })
    .await
    .map_err(|e| {
        tracing::error!(error = %e, "timetable search failed");
        ApiError::BadRequest("generateFailed")
    })?;
    let mut schedule = l.current.clone();
    for (&i, place) in kept.iter().zip(found) {
        schedule[i] = place;
    }
    let unplaced: Vec<&String> = movable.iter().filter(|&&i| schedule[i].is_none()).map(|&i| &l.rounds[i].id).collect();

    if g.apply {
        let mut tx = s.db.begin().await?;
        for &i in &movable {
            let room = schedule[i].map(|p| &l.room_ids[p.0]);
            let at = schedule[i].and_then(|p| utc_of(p.1));
            sqlx::query(r#"UPDATE "Round" SET "roomId" = $2, "scheduledAt" = $3 WHERE id = $1 AND status::text IN ('DRAFT', 'SEATED')"#)
                .bind(&l.rounds[i].id)
                .bind(room)
                .bind(at)
                .execute(&mut *tx)
                .await?;
        }
        let after = json!({ "rounds": movable.len(), "unplaced": unplaced.len(), "gapMinutes": g.gap_minutes, "priority": g.priority_category_ids });
        audit::write(&mut tx, AuditEntry { actor: actor(&user), action: "timetable.generate", entity_type: "Edition", entity_id: &edition, edition_id: Some(&edition), before: None, after: Some(after), reason: None, ip: None }).await?;
        tx.commit().await?;
    }

    let mut out = view(&l, &schedule);
    out["ok"] = json!(true);
    out["applied"] = json!(g.apply);
    out["unplaced"] = json!(unplaced);
    Ok(Json(out).into_response())
}
