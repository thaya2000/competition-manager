//! Print center: src/server/queries/print.ts, components/print/* and app/api/pdf/route.ts.
use std::{collections::HashMap, sync::LazyLock};

use axum::{
    Json, Router,
    body::Bytes,
    extract::{Query, State},
    http::{StatusCode, header},
    response::{IntoResponse, Response},
    routing::{get, post},
};
use axum_extra::extract::cookie::CookieJar;
use chrono::{NaiveDateTime, TimeZone};
use serde::Deserialize;
use serde_json::{Value, json};
use sqlx::{PgConnection, Row};

use super::{
    AppState,
    guard::csrf_guarded,
    planning::{iso, key_err, locale_of, localized, not_found, round_label},
    seating::current_edition,
};
use crate::{
    audit::{self, Actor, AuditEntry},
    auth::{permissions::Action, session::AuthUser},
    domain::{certificates::escape_html, sheet_template::{self, Options}},
    error::ApiError,
    pdf,
};

pub fn routes() -> Router<AppState> {
    csrf_guarded(
        Router::new()
            .route("/api/pdf", post(print_pdf))
            .route("/api/print/get-print-rounds", get(get_rounds))
            .route("/api/print/get-print-slips", get(get_slips))
            .route("/api/print/get-print-options", get(get_options))
            .route("/api/print/get-sheet-template", get(get_template))
            .route("/api/print/save-sheet-template", post(save_template))
            .route("/api/print/save-sheet-options", post(save_options))
            .route("/api/print/mark-sheets-html", get(mark_sheets_html)),
    )
}

#[derive(Deserialize)]
struct Params {
    #[serde(default)]
    kind: String,
    scope: String,
    id: Option<String>,
    edition: String,
    locale: Option<String>,
}

fn scope_ok(scope: &str, id: Option<&str>) -> bool {
    match scope {
        "all" => true,
        "round" | "competition" | "category" => id.is_some_and(|i| !i.is_empty()),
        _ => false,
    }
}

struct Context {
    edition: String,
    year: i32,
    venue: Option<String>,
}

impl Context {
    fn json(&self) -> Value {
        json!({ "editionName": self.edition, "year": self.year, "venue": self.venue })
    }
}

async fn context(c: &mut PgConnection, edition: &str, locale: &str) -> Result<Option<Context>, sqlx::Error> {
    let row = sqlx::query(r#"SELECT name, "nameTa", year, venue FROM "Edition" WHERE id = $1"#).bind(edition).fetch_optional(c).await?;
    Ok(row.map(|r| Context { edition: localized(locale, r.get("name"), r.get("nameTa")), year: r.get("year"), venue: r.get("venue") }))
}

fn person_name(r: &sqlx::postgres::PgRow, locale: &str) -> String {
    let first = localized(locale, r.get("firstName"), r.get("firstNameTa"));
    let last = localized(locale, r.get("lastName"), r.get("lastNameTa"));
    format!("{first} {last}").trim().to_string()
}

struct Seat {
    seat: i32,
    index: String,
    name: String,
    school: String,
    grade: String,
}

struct PrintRound {
    id: String,
    category: String,
    competition: String,
    label: String,
    stage: String,
    room: Option<String>,
    scheduled: Option<NaiveDateTime>,
    criteria: Vec<(String, String, f64)>,
    /// assigned judges, or one blank sheet (name None) when nobody is assigned yet
    judges: Vec<(i32, Option<String>)>,
    seats: Vec<Seat>,
}

/// Rounds in scope with their seats, criteria and judges. Rounds without seats are only counted.
async fn rounds(c: &mut PgConnection, edition: &str, scope: &str, id: &str, locale: &str) -> Result<(Vec<PrintRound>, usize), sqlx::Error> {
    let rows = sqlx::query(
        r#"SELECT r.id, r.stage::text AS stage, r.sequence, r."scheduledAt", COALESCE(r."schemeOverrideId", k."markingSchemeId") AS scheme,
                  m.name AS room, m.building, k.name, k."nameTa", a.name AS category, a."nameTa" AS category_ta
           FROM "Round" r JOIN "Competition" k ON k.id = r."competitionId" JOIN "AgeCategory" a ON a.id = k."ageCategoryId"
           LEFT JOIN "Room" m ON m.id = r."roomId"
           WHERE a."editionId" = $1 AND ($2 = 'all' OR ($2 = 'round' AND r.id = $3) OR ($2 = 'competition' AND k.id = $3) OR ($2 = 'category' AND a.id = $3))
           ORDER BY a."sortOrder", k."sortOrder", r.sequence"#,
    )
    .bind(edition)
    .bind(scope)
    .bind(id)
    .fetch_all(&mut *c)
    .await?;
    let mut out = Vec::new();
    let mut empty = 0;
    for r in rows {
        let round: String = r.get("id");
        let seats: Vec<Seat> = sqlx::query(
            r#"SELECT s."seatNumber", n."indexNumber", n.school, n.grade, p."firstName", p."lastName", p."firstNameTa", p."lastNameTa"
               FROM "RoundSeat" s JOIN "Participation" q ON q.id = s."participationId" JOIN "Entry" n ON n.id = q."entryId" JOIN "Person" p ON p.id = n."personId"
               WHERE s."roundId" = $1 AND NOT q.withdrawn AND n.status::text = 'REGISTERED' ORDER BY s."seatNumber""#,
        )
        .bind(&round)
        .fetch_all(&mut *c)
        .await?
        .iter()
        .map(|s| Seat { seat: s.get("seatNumber"), index: s.get("indexNumber"), name: person_name(s, locale), school: s.get("school"), grade: s.get("grade") })
        .collect();
        if seats.is_empty() {
            empty += 1;
            continue;
        }
        let criteria: Vec<(String, String, Option<String>, f64)> =
            sqlx::query_as(r#"SELECT id, name, "nameTa", "maxMarks"::float8 FROM "Criterion" WHERE "schemeId" = $1 ORDER BY "sortOrder""#)
                .bind(r.get::<Option<String>, _>("scheme"))
                .fetch_all(&mut *c)
                .await?;
        let assigned: Vec<(i32, String, Option<String>)> =
            sqlx::query_as(r#"SELECT a.slot, j.name, j.title FROM "JudgeAssignment" a JOIN "Judge" j ON j.id = a."judgeId" WHERE a."roundId" = $1 ORDER BY a.slot"#)
                .bind(&round)
                .fetch_all(&mut *c)
                .await?;
        let judges = if assigned.is_empty() {
            vec![(1, None)]
        } else {
            assigned
                .into_iter()
                .map(|(slot, name, title)| (slot, Some(match title.filter(|t| !t.is_empty()) { Some(t) => format!("{t} {name}"), None => name })))
                .collect()
        };
        let stage: String = r.get("stage");
        let room = r
            .get::<Option<String>, _>("room")
            .map(|n| [Some(n), r.get::<Option<String>, _>("building")].into_iter().flatten().filter(|s| !s.is_empty()).collect::<Vec<_>>().join(", "));
        out.push(PrintRound {
            id: round,
            category: localized(locale, r.get("category"), r.get("category_ta")),
            competition: localized(locale, r.get("name"), r.get("nameTa")),
            label: round_label(locale, &stage, r.get("sequence")),
            stage,
            room,
            scheduled: r.get("scheduledAt"),
            criteria: criteria.into_iter().map(|(id, en, ta, max)| (id, localized(locale, en, ta), max)).collect(),
            judges,
            seats,
        });
    }
    Ok((out, empty))
}

struct Item {
    competition: String,
    round: Option<String>,
    room: Option<String>,
    scheduled: Option<NaiveDateTime>,
    seat: Option<i32>,
}

struct Slip {
    entry: String,
    index: String,
    name: String,
    school: String,
    grade: String,
    category: String,
    items: Vec<Item>,
}

/// One slip per registered participant in scope, listing their competitions with room, time and seat once seated.
async fn slips(c: &mut PgConnection, edition: &str, scope: &str, id: &str, locale: &str) -> Result<Vec<Slip>, sqlx::Error> {
    // One row per participation; the earliest round it is seated in.
    let rows = sqlx::query(
        r#"SELECT n.id AS entry, n."indexNumber", n.school, n.grade, p."firstName", p."lastName", p."firstNameTa", p."lastNameTa",
                  a.name AS category, a."nameTa" AS category_ta, k.name, k."nameTa",
                  s.stage, s.sequence, s.room, s."scheduledAt", s."seatNumber"
           FROM "Participation" q JOIN "Entry" n ON n.id = q."entryId" JOIN "Person" p ON p.id = n."personId"
           JOIN "AgeCategory" a ON a.id = n."ageCategoryId" JOIN "Competition" k ON k.id = q."competitionId"
           LEFT JOIN LATERAL (SELECT r.stage::text AS stage, r.sequence, m.name AS room, r."scheduledAt", x."seatNumber"
               FROM "RoundSeat" x JOIN "Round" r ON r.id = x."roundId" LEFT JOIN "Room" m ON m.id = r."roomId"
               WHERE x."participationId" = q.id ORDER BY r.sequence LIMIT 1) s ON true
           WHERE n."editionId" = $1 AND n.status::text = 'REGISTERED' AND NOT q.withdrawn
             AND ($2 = 'all' OR ($2 = 'competition' AND k.id = $3) OR ($2 = 'category' AND k."ageCategoryId" = $3)
                  OR ($2 = 'round' AND EXISTS (SELECT 1 FROM "RoundSeat" y WHERE y."participationId" = q.id AND y."roundId" = $3)))
           ORDER BY a."sortOrder", n."indexSeq", n.id, k."sortOrder""#,
    )
    .bind(edition)
    .bind(scope)
    .bind(id)
    .fetch_all(c)
    .await?;
    let mut out: Vec<Slip> = Vec::new();
    for r in rows {
        let entry: String = r.get("entry");
        if out.last().is_none_or(|s| s.entry != entry) {
            out.push(Slip {
                entry,
                index: r.get("indexNumber"),
                name: person_name(&r, locale),
                school: r.get("school"),
                grade: r.get("grade"),
                category: localized(locale, r.get("category"), r.get("category_ta")),
                items: vec![],
            });
        }
        let stage: Option<String> = r.get("stage");
        let item = Item {
            competition: localized(locale, r.get("name"), r.get("nameTa")),
            round: stage.map(|s| round_label(locale, &s, r.get::<Option<i32>, _>("sequence").unwrap_or(1))),
            room: r.get("room"),
            scheduled: r.get("scheduledAt"),
            seat: r.get("seatNumber"),
        };
        if let Some(slip) = out.last_mut() {
            slip.items.push(item);
        }
    }
    Ok(out)
}

// ───────────────────────── JSON reads ─────────────────────────

fn read_params(q: &HashMap<String, String>) -> Option<(&str, &str, &str)> {
    let scope = q.get("scope")?.as_str();
    let id = q.get("id").map(String::as_str);
    scope_ok(scope, id).then(|| (q.get("editionId").map(String::as_str).unwrap_or_default(), scope, id.unwrap_or_default()))
}

fn invalid() -> Response {
    key_err(StatusCode::BAD_REQUEST, "badRequest")
}

async fn get_rounds(user: AuthUser, State(s): State<AppState>, jar: CookieJar, Query(q): Query<HashMap<String, String>>) -> Result<Response, ApiError> {
    user.require(Action::PlanningManage)?;
    let Some((edition, scope, id)) = read_params(&q) else { return Ok(invalid()) };
    let locale = locale_of(&q, &jar);
    let mut c = s.db.acquire().await?;
    let Some(ctx) = context(&mut c, edition, locale).await? else { return Ok(not_found()) };
    let (list, empty) = rounds(&mut c, edition, scope, id, locale).await?;
    let out: Vec<Value> = list
        .iter()
        .map(|r| {
            json!({
                "id": r.id, "editionName": ctx.edition, "year": ctx.year, "venue": ctx.venue,
                "category": r.category, "competition": r.competition, "roundLabel": r.label, "stage": r.stage,
                "room": r.room, "scheduledAt": r.scheduled.map(iso),
                "criteria": r.criteria.iter().map(|(id, name, max)| json!({ "id": id, "name": name, "max": max })).collect::<Vec<_>>(),
                "judges": r.judges.iter().map(|(slot, name)| json!({ "slot": slot, "name": name })).collect::<Vec<_>>(),
                "seats": r.seats.iter().map(|s| json!({ "seat": s.seat, "indexNumber": s.index, "name": s.name, "school": s.school, "grade": s.grade })).collect::<Vec<_>>(),
            })
        })
        .collect();
    Ok(Json(json!({ "context": ctx.json(), "rounds": out, "empty": empty })).into_response())
}

async fn get_slips(user: AuthUser, State(s): State<AppState>, jar: CookieJar, Query(q): Query<HashMap<String, String>>) -> Result<Response, ApiError> {
    user.require(Action::PlanningManage)?;
    let Some((edition, scope, id)) = read_params(&q) else { return Ok(invalid()) };
    let locale = locale_of(&q, &jar);
    let mut c = s.db.acquire().await?;
    let Some(ctx) = context(&mut c, edition, locale).await? else { return Ok(not_found()) };
    let out: Vec<Value> = slips(&mut c, edition, scope, id, locale)
        .await?
        .iter()
        .map(|s| {
            json!({
                "indexNumber": s.index, "name": s.name, "school": s.school, "grade": s.grade, "category": s.category,
                "items": s.items.iter().map(|i| json!({ "competition": i.competition, "round": i.round, "room": i.room, "scheduledAt": i.scheduled.map(iso), "seat": i.seat })).collect::<Vec<_>>(),
            })
        })
        .collect();
    Ok(Json(json!({ "context": ctx.json(), "slips": out })).into_response())
}

async fn get_options(user: AuthUser, State(s): State<AppState>, jar: CookieJar, Query(q): Query<HashMap<String, String>>) -> Result<Response, ApiError> {
    user.require(Action::PlanningManage)?;
    let locale = locale_of(&q, &jar);
    let mut c = s.db.acquire().await?;
    let edition = match q.get("editionId") {
        Some(id) => id.clone(),
        None => current_edition(&mut c, &jar).await?.unwrap_or_default(),
    };
    let rows = sqlx::query(
        r#"SELECT a.id AS category_id, a.name AS category, a."nameTa" AS category_ta, k.id AS competition_id, k.name, k."nameTa",
                  r.id AS round_id, r.stage::text AS stage, r.sequence, (SELECT COUNT(*) FROM "RoundSeat" s WHERE s."roundId" = r.id) AS seats
           FROM "AgeCategory" a LEFT JOIN "Competition" k ON k."ageCategoryId" = a.id LEFT JOIN "Round" r ON r."competitionId" = k.id
           WHERE a."editionId" = $1 ORDER BY a."sortOrder", a.id, k."sortOrder", k.id, r.sequence"#,
    )
    .bind(&edition)
    .fetch_all(&mut *c)
    .await?;
    let mut out: Vec<Value> = Vec::new();
    for r in rows {
        let category: String = r.get("category_id");
        if out.last().is_none_or(|v| v["id"] != category.as_str()) {
            out.push(json!({ "id": category, "name": localized(locale, r.get("category"), r.get("category_ta")), "competitions": [] }));
        }
        let Some(competition) = r.get::<Option<String>, _>("competition_id") else { continue };
        let Some(list) = out.last_mut().and_then(|v| v["competitions"].as_array_mut()) else { continue };
        if list.last().is_none_or(|v| v["id"] != competition.as_str()) {
            list.push(json!({ "id": competition, "name": localized(locale, r.get("name"), r.get("nameTa")), "rounds": [] }));
        }
        let Some(round) = r.get::<Option<String>, _>("round_id") else { continue };
        let stage: String = r.get("stage");
        if let Some(rounds) = list.last_mut().and_then(|v| v["rounds"].as_array_mut()) {
            rounds.push(json!({ "id": round, "label": round_label(locale, &stage, r.get("sequence")), "seats": r.get::<i64, _>("seats") }));
        }
    }
    Ok(Json(out).into_response())
}

// ───────────────────────── documents ─────────────────────────

/// `print.doc` messages of the document language (not the viewer's).
struct Doc {
    ta: bool,
}

impl Doc {
    fn new(locale: &str) -> Self {
        Self { ta: locale == "ta" }
    }

    /// Escaped message for a dot-separated key under `doc`.
    fn t(&self, key: &str) -> String {
        static EN: LazyLock<Value> = LazyLock::new(|| serde_json::from_str(include_str!("../../../messages/en/print.json")).expect("en/print.json"));
        static TA: LazyLock<Value> = LazyLock::new(|| serde_json::from_str(include_str!("../../../messages/ta/print.json")).expect("ta/print.json"));
        let root = &(if self.ta { &TA } else { &EN })["doc"];
        escape_html(key.split('.').fold(root, |v, k| &v[k]).as_str().unwrap_or_default())
    }

    fn with(&self, key: &str, name: &str, value: &str) -> String {
        self.t(key).replace(&format!("{{{name}}}"), value)
    }

    /// The ICU `{count, plural, one {..} other {..}}` form used by the two counting messages.
    fn count(&self, key: &str, n: usize) -> String {
        plural(&self.t(key), n)
    }

    /// Medium date and 24h time in the event time zone, as en-GB / ta-LK format it.
    fn when(&self, t: Option<NaiveDateTime>) -> Option<String> {
        use chrono::{Datelike, Timelike};
        const EN: [&str; 12] = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sept", "Oct", "Nov", "Dec"];
        const TA: [&str; 12] = ["ஜன.", "பிப்.", "மார்.", "ஏப்.", "மே", "ஜூன்", "ஜூலை", "ஆக.", "செப்.", "அக்.", "நவ.", "டிச."];
        let tz: chrono_tz::Tz = std::env::var("TZ_EVENT").ok().and_then(|t| t.parse().ok()).unwrap_or(chrono_tz::Asia::Colombo);
        let d = tz.from_utc_datetime(&t?);
        let month = if self.ta { TA } else { EN }[d.month0() as usize];
        let comma = if self.ta { "," } else { "" };
        Some(format!("{} {month}{comma} {}, {:02}:{:02}", d.day(), d.year(), d.hour(), d.minute()))
    }
}

fn plural(message: &str, n: usize) -> String {
    let branch = if n == 1 { "one {" } else { "other {" };
    let Some(start) = message.find(branch).map(|i| i + branch.len()) else { return message.to_string() };
    let mut depth = 0;
    let end = message[start..]
        .char_indices()
        .find(|(_, c)| {
            match c {
                '{' => depth += 1,
                '}' if depth == 0 => return true,
                '}' => depth -= 1,
                _ => {}
            }
            false
        })
        .map_or(message.len(), |(i, _)| start + i);
    message[start..end].replace('#', &n.to_string())
}

fn max_marks(n: f64) -> String {
    if n.fract() == 0.0 { format!("{n}") } else { format!("{n:.2}").trim_end_matches('0').trim_end_matches('.').to_string() }
}

fn head(ctx: &Context, kind: &str) -> String {
    let venue = ctx.venue.as_deref().filter(|v| !v.is_empty()).map(|v| format!("<small>{}</small>", escape_html(v))).unwrap_or_default();
    format!(r#"<div class="pr-head"><div class="pr-edition">{}{venue}</div><div class="pr-kind">{kind}</div></div>"#, escape_html(&ctx.edition))
}

fn meta_item(label: String, value: String, wide: bool) -> String {
    format!(r#"<div{}><dt>{label}</dt><dd>{value}</dd></div>"#, if wide { r#" class="wide""# } else { "" })
}

fn round_meta(t: &Doc, r: &PrintRound, extra: &str) -> String {
    let tba = t.t("toBeAnnounced");
    format!(
        r#"<dl class="pr-meta">{}{}{}{}{}{extra}</dl>"#,
        meta_item(t.t("category"), escape_html(&r.category), false),
        meta_item(t.t("competition"), escape_html(&r.competition), true),
        meta_item(t.t("round"), {
            let (label, stage) = (escape_html(&r.label), t.t(&format!("stage.{}", r.stage)));
            if label == stage { label } else { format!("{label}, {stage}") }
        }, false),
        meta_item(t.t("room"), r.room.as_deref().map(escape_html).unwrap_or_else(|| tba.clone()), false),
        meta_item(t.t("time"), t.when(r.scheduled).unwrap_or(tba), false),
    )
}

fn th(label: String, num: bool) -> String {
    format!("<th{}>{label}</th>", if num { r#" class="num""# } else { "" })
}

fn seat_cells(s: &Seat) -> String {
    format!(r#"<td class="seat">{}</td><td class="idx">{}</td><td class="nm">{}</td>"#, s.seat, escape_html(&s.index), escape_html(&s.name))
}

fn signatures(a: String, b: String) -> String {
    format!(r#"<div class="pr-foot"><div class="pr-sign">{a}</div><div class="pr-sign">{b}</div></div>"#)
}

fn sheet(body: String) -> String {
    format!(r#"<section class="pr-sheet">{body}</section>"#)
}

/// One sheet per judge per round, a column per criterion, laid out by `design`.
/// `blank` leaves the round details empty, for previewing a design.
fn mark_sheets(t: &Doc, ctx: &Context, rounds: &[PrintRound], design: &str, options: &Options, locale: &str, blank: bool) -> String {
    let mut out = String::new();
    let line = r#"<span class="pr-fill"></span>"#.to_string();
    let design = options.apply(design);
    let logo = options.logo.as_deref().map(|l| format!(r#"<img class="pr-logo" alt="" src="{l}">"#)).unwrap_or_default();
    let title = options.title.get(locale);
    for r in rounds {
        let total: f64 = r.criteria.iter().map(|c| c.2).sum();
        let columns: String = r
            .criteria
            .iter()
            .map(|c| th(format!("{}<small>{}</small>", escape_html(&c.1), t.with("max", "max", &max_marks(c.2))), true))
            .collect();
        let rows: String = r
            .seats
            .iter()
            .map(|s| {
                let remarks = if options.remarks { r#"<td class="rem"></td>"# } else { "" };
                format!(r#"<tr>{}{}<td class="tot"></td>{remarks}</tr>"#, seat_cells(s), r#"<td class="crit"></td>"#.repeat(r.criteria.len()))
            })
            .collect();
        let dense = if r.criteria.len() > 5 { " pr-dense" } else { "" };
        let table = format!(
            r#"<table class="pr-table pr-marks{dense}"><thead><tr>{}{}{}{columns}{}{}</tr></thead><tbody>{rows}</tbody></table>"#,
            th(t.t("seat"), true),
            th(t.t("index"), false),
            th(t.t("name"), false),
            th(format!("{}<small>{}</small>", t.t("total"), t.with("max", "max", &max_marks(total))), true),
            if options.remarks { th(t.t("remarks"), false) } else { String::new() },
        );
        let known = |v: String| if blank { line.clone() } else { v };
        let stage = t.t(&format!("stage.{}", r.stage));
        let label = escape_html(&r.label);
        let values = [
            ("edition_name", escape_html(&ctx.edition)),
            ("venue", escape_html(ctx.venue.as_deref().unwrap_or_default())),
            ("kind", if title.is_empty() { t.t("marksheet") } else { escape_html(title) }),
            ("logo", logo.clone()),
            ("footer_note", escape_html(options.footer_note.get(locale))),
            ("category", if blank { line.clone() } else { escape_html(&r.category) }),
            ("event", known(escape_html(&r.competition))),
            ("round", known(if label == stage { label.clone() } else { format!("{label}, {stage}") })),
            ("room", known(r.room.as_deref().map(escape_html).unwrap_or_else(|| t.t("toBeAnnounced")))),
            ("time", known(t.when(r.scheduled).unwrap_or_else(|| t.t("toBeAnnounced")))),
            ("marks_table", table),
            ("label_category", t.t("category")),
            ("label_event", t.t("competition")),
            ("label_round", t.t("round")),
            ("label_room", t.t("room")),
            ("label_time", t.t("time")),
            ("label_judge", t.t("judge")),
            ("label_judge_signature", t.t("judgeSignature")),
            ("label_checked_by", t.t("checkedBy")),
            ("label_date", t.t("date")),
        ];
        for (slot, name) in &r.judges {
            let slot_name = t.with("judgeSlot", "slot", &slot.to_string());
            let judge = format!("{slot_name}{}", name.as_deref().map(|n| format!(", {}", escape_html(n))).unwrap_or_else(|| line.clone()));
            let mut all: Vec<(&str, &str)> = values.iter().map(|(k, v)| (*k, v.as_str())).collect();
            all.push(("judge", &judge));
            all.push(("judge_slot", &slot_name));
            out.push_str(&format!(r#"<section class="pr-sheet pr-marksheet">{}</section>"#, sheet_template::fill(&design, &all)));
        }
    }
    out
}

/// What an edition changed about its mark sheet: an imported design and its switches.
struct Design {
    html: Option<String>,
    options: Options,
}

impl Design {
    /// Anything changed, so the server has to draw the sheet rather than the built-in preview.
    fn custom(&self) -> bool {
        self.html.is_some() || self.options != Options::default()
    }
}

async fn design_of(c: &mut PgConnection, edition: &str) -> Result<Design, sqlx::Error> {
    let row: Option<(Option<String>, Option<Value>)> =
        sqlx::query_as(r#"SELECT "markSheetTemplate", "markSheetOptions" FROM "Edition" WHERE id = $1"#).bind(edition).fetch_optional(c).await?;
    let (html, options) = row.unwrap_or_default();
    Ok(Design { html, options: options.and_then(|v| serde_json::from_value(v).ok()).unwrap_or_default() })
}

/// The finished document: the built-in design unless the edition has its own.
fn mark_sheet_document(t: &Doc, locale: &str, ctx: &Context, rounds: &[PrintRound], design: &Design, blank: bool) -> String {
    let html = design.html.as_deref().unwrap_or(sheet_template::DEFAULT);
    let main = mark_sheets(t, ctx, rounds, html, &design.options, locale, blank);
    let main = if main.is_empty() { empty_page(t) } else { main };
    match design.html {
        Some(_) => pdf::designed_document(locale, &main),
        None => pdf::print_document(locale, &main),
    }
}

async fn get_template(user: AuthUser, State(s): State<AppState>, Query(q): Query<HashMap<String, String>>) -> Result<Response, ApiError> {
    user.require(Action::PlanningManage)?;
    let Some(edition) = q.get("editionId") else { return Ok(invalid()) };
    let design = design_of(&mut *s.db.acquire().await?, edition).await?;
    Ok(Json(json!({
        "custom": design.custom(),
        "imported": design.html.is_some(),
        "options": design.options,
        "canEdit": user.require(Action::SetupManage).is_ok(),
        "html": design.html.unwrap_or_else(|| sheet_template::DEFAULT.to_string()),
    }))
    .into_response())
}

/// `html: null` goes back to the built-in design.
async fn save_template(user: AuthUser, State(s): State<AppState>, body: Bytes) -> Result<Response, ApiError> {
    user.require(Action::SetupManage)?;
    let Ok(v) = serde_json::from_slice::<Value>(&body) else { return Ok(invalid()) };
    let Some(edition) = v.get("editionId").and_then(Value::as_str) else { return Ok(invalid()) };
    let html = match v.get("html") {
        Some(Value::Null) => None,
        Some(Value::String(h)) => match sheet_template::check(h) {
            Ok(()) => Some(h.as_str()),
            Err(key) => return Ok(key_err(StatusCode::BAD_REQUEST, key)),
        },
        _ => return Ok(invalid()),
    };
    let mut tx = s.db.begin().await?;
    let before = design_of(&mut tx, edition).await?.html;
    let done = sqlx::query(r#"UPDATE "Edition" SET "markSheetTemplate" = $2 WHERE id = $1"#).bind(edition).bind(html).execute(&mut *tx).await?;
    if done.rows_affected() == 0 {
        return Ok(not_found());
    }
    audit::write(
        &mut tx,
        AuditEntry {
            actor: Actor { kind: "user", id: Some(user.id.clone()), name: Some(user.name.clone()) },
            action: "edition.markSheetDesign",
            entity_type: "Edition",
            entity_id: edition,
            edition_id: Some(edition),
            before: Some(json!({ "html": before })),
            after: Some(json!({ "html": html })),
            reason: None,
            ip: None,
        },
    )
    .await?;
    tx.commit().await?;
    Ok(Json(json!({ "ok": true })).into_response())
}

async fn save_options(user: AuthUser, State(s): State<AppState>, body: Bytes) -> Result<Response, ApiError> {
    user.require(Action::SetupManage)?;
    let Ok(v) = serde_json::from_slice::<Value>(&body) else { return Ok(invalid()) };
    let Some(edition) = v.get("editionId").and_then(Value::as_str) else { return Ok(invalid()) };
    let Some(options) = v.get("options").and_then(|o| serde_json::from_value::<Options>(o.clone()).ok()) else { return Ok(invalid()) };
    if let Err(key) = options.check() {
        return Ok(key_err(StatusCode::BAD_REQUEST, key));
    }
    let mut tx = s.db.begin().await?;
    let before = design_of(&mut tx, edition).await?.options;
    // the audit log records that the logo changed, not the picture itself
    let brief = |o: &Options| json!(Options { logo: o.logo.as_ref().map(|l| format!("picture, {} bytes", l.len())), ..o.clone() });
    let done = sqlx::query(r#"UPDATE "Edition" SET "markSheetOptions" = $2 WHERE id = $1"#).bind(edition).bind(json!(options)).execute(&mut *tx).await?;
    if done.rows_affected() == 0 {
        return Ok(not_found());
    }
    audit::write(
        &mut tx,
        AuditEntry {
            actor: Actor { kind: "user", id: Some(user.id.clone()), name: Some(user.name.clone()) },
            action: "edition.markSheetOptions",
            entity_type: "Edition",
            entity_id: edition,
            edition_id: Some(edition),
            before: Some(brief(&before)),
            after: Some(brief(&options)),
            reason: None,
            ip: None,
        },
    )
    .await?;
    tx.commit().await?;
    Ok(Json(json!({ "ok": true })).into_response())
}

/// Mark sheets as a page, for the on-screen preview and browser printing of an imported design.
/// `sample=1` shows blank rows with the `criteria` given (the scheme being edited).
async fn mark_sheets_html(user: AuthUser, State(s): State<AppState>, jar: CookieJar, Query(q): Query<HashMap<String, String>>) -> Result<Response, ApiError> {
    user.require(Action::PlanningManage)?;
    let locale = locale_of(&q, &jar);
    let Some(edition) = q.get("editionId") else { return Ok(invalid()) };
    let mut c = s.db.acquire().await?;
    let Some(ctx) = context(&mut c, edition, locale).await? else { return Ok(not_found()) };
    let design = design_of(&mut c, edition).await?;
    let sample = q.contains_key("sample");
    let list = if sample {
        let criteria: Vec<(String, f64)> = q.get("criteria").and_then(|v| serde_json::from_str(v).ok()).unwrap_or_default();
        vec![PrintRound {
            id: String::new(),
            category: String::new(),
            competition: String::new(),
            label: String::new(),
            stage: "SINGLE".into(),
            room: None,
            scheduled: None,
            criteria: criteria.into_iter().map(|(name, max)| (String::new(), name, max)).collect(),
            judges: vec![(1, None)],
            seats: (1..=20).map(|seat| Seat { seat, index: String::new(), name: String::new(), school: String::new(), grade: String::new() }).collect(),
        }]
    } else {
        let Some((edition, scope, id)) = read_params(&q) else { return Ok(invalid()) };
        rounds(&mut c, edition, scope, id, locale).await?.0
    };
    let mut html = mark_sheet_document(&Doc::new(locale), locale, &ctx, &list, &design, sample);
    if sample {
        // only the sheet itself, edge to edge, so the preview can scale it
        html = html.replacen("</head>", "<style>.print-root{padding:0;background:#fff}.pr-sheet{margin:0;box-shadow:none}</style></head>", 1);
    }
    Ok(([(header::CONTENT_TYPE, "text/html; charset=utf-8"), (header::CACHE_CONTROL, "no-store")], html).into_response())
}

/// Attendance list (present / absent boxes and signature) or, with `door`, the list posted at the room door.
fn roll_lists(t: &Doc, ctx: &Context, rounds: &[PrintRound], door: bool) -> String {
    let (present, absent) = (t.t("present"), t.t("absent"));
    rounds
        .iter()
        .map(|r| {
            let rows: String = r
                .seats
                .iter()
                .map(|s| {
                    let extra = if door {
                        String::new()
                    } else {
                        format!(
                            r#"<td>{}</td><td style="white-space:nowrap"><span class="pr-box"></span>{present} <span class="pr-box" style="margin-left:2mm"></span>{absent}</td><td style="width:28mm"></td>"#,
                            escape_html(&s.grade)
                        )
                    };
                    format!("<tr>{}<td>{}</td>{extra}</tr>", seat_cells(s), escape_html(&s.school))
                })
                .collect();
            let mut columns = [th(t.t("seat"), true), th(t.t("index"), false), th(t.t("name"), false), th(t.t("school"), false)].concat();
            if !door {
                columns.push_str(&[th(t.t("grade"), false), th(format!("{present} / {absent}"), false), th(t.t("signature"), false)].concat());
            }
            let (kind, class) = if door { ("doorList", "pr-door") } else { ("attendance", "pr-roll") };
            let foot = if door { String::new() } else { signatures(t.t("signature"), t.t("date")) };
            sheet(format!(
                r#"{}{}<table class="pr-table {class}"><thead><tr>{columns}</tr></thead><tbody>{rows}</tbody></table><p class="pr-count">{}</p>{foot}"#,
                head(ctx, &t.t(kind)),
                round_meta(t, r, ""),
                t.count("participants", r.seats.len()),
            ))
        })
        .collect()
}

/// Cut-out slips, 8 per A4 page.
fn slip_pages(t: &Doc, ctx: &Context, slips: &[Slip]) -> String {
    slips
        .chunks(8)
        .map(|page| {
            let cards: String = page
                .iter()
                .map(|s| {
                    let items: String = s
                        .items
                        .iter()
                        .map(|i| {
                            let parts = [
                                Some(i.room.as_deref().map(escape_html).unwrap_or_else(|| t.t("toBeAnnounced"))),
                                t.when(i.scheduled),
                                i.seat.map(|n| format!("{} {n}", t.t("seat"))),
                            ];
                            format!("<li><b>{}</b><span>{}</span></li>", escape_html(&i.competition), parts.into_iter().flatten().collect::<Vec<_>>().join(", "))
                        })
                        .collect();
                    let sub = [&s.school, &s.grade].into_iter().filter(|v| !v.is_empty()).map(|v| escape_html(v)).collect::<Vec<_>>().join(", ");
                    format!(
                        r#"<article class="pr-slip"><div class="pr-slip-top"><span class="pr-slip-ed">{}</span><span class="pr-slip-cat">{}</span></div><div class="pr-slip-idx">{}</div><div><div class="pr-slip-name">{}</div><div class="pr-slip-sub">{sub}</div></div><ul>{items}</ul></article>"#,
                        escape_html(&ctx.edition),
                        escape_html(&s.category),
                        escape_html(&s.index),
                        escape_html(&s.name),
                    )
                })
                .collect();
            sheet(format!(r#"<div class="pr-slips">{cards}</div>"#))
        })
        .collect()
}

fn empty_page(t: &Doc) -> String {
    format!(r#"<div class="pr-empty"><h1>{}</h1><p>{}</p></div>"#, t.t("emptyTitle"), t.t("emptyDesc"))
}

async fn print_pdf(user: AuthUser, State(s): State<AppState>, body: Bytes) -> Result<Response, ApiError> {
    user.require(Action::PlanningManage)?;
    let Ok(p) = serde_json::from_slice::<Params>(&body) else { return Ok(invalid()) };
    let locale = p.locale.as_deref().unwrap_or("en");
    let kind_ok = matches!(p.kind.as_str(), "marksheets" | "attendance" | "doors" | "slips");
    if !kind_ok || !matches!(locale, "en" | "ta") || p.edition.is_empty() || !scope_ok(&p.scope, p.id.as_deref()) {
        return Ok(invalid());
    }
    let id = p.id.as_deref().unwrap_or_default();
    let html = {
        let mut c = s.db.acquire().await?;
        let Some(ctx) = context(&mut c, &p.edition, locale).await? else { return Ok(not_found()) };
        let t = Doc::new(locale);
        if p.kind == "marksheets" {
            let (list, _) = rounds(&mut c, &p.edition, &p.scope, id, locale).await?;
            let design = design_of(&mut c, &p.edition).await?;
            mark_sheet_document(&t, locale, &ctx, &list, &design, false)
        } else {
            let main = if p.kind == "slips" {
                slip_pages(&t, &ctx, &slips(&mut c, &p.edition, &p.scope, id, locale).await?)
            } else {
                let (list, _) = rounds(&mut c, &p.edition, &p.scope, id, locale).await?;
                roll_lists(&t, &ctx, &list, p.kind == "doors")
            };
            pdf::print_document(locale, &if main.is_empty() { empty_page(&t) } else { main })
        }
    };
    Ok(match pdf::render(html).await {
        Ok(bytes) => (
            [
                (header::CONTENT_TYPE, "application/pdf".to_string()),
                (header::CONTENT_DISPOSITION, format!("attachment; filename=\"{}-{}-{locale}.pdf\"", p.kind, p.scope)),
                (header::CACHE_CONTROL, "no-store".to_string()),
            ],
            bytes,
        )
            .into_response(),
        Err(e) => {
            tracing::error!(error = %format!("{e:#}"), "print pdf failed");
            key_err(StatusCode::INTERNAL_SERVER_ERROR, "pdfFailed")
        }
    })
}

#[cfg(test)]
mod tests {
    #[test]
    fn plural_picks_a_branch() {
        let m = "{count, plural, one {# participant} other {# participants}}";
        assert_eq!(super::plural(m, 1), "1 participant");
        assert_eq!(super::plural(m, 3), "3 participants");
    }
}
