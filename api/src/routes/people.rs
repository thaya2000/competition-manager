//! People (src/server/actions/people.ts, queries/people.ts, queries/people-search.ts).
use std::collections::{HashMap, HashSet};

use axum::{
    Json, Router,
    extract::{Query, State},
    http::StatusCode,
    response::{IntoResponse, Response},
    routing::{get, post},
};
use axum_extra::extract::cookie::CookieJar;
use chrono::NaiveDate;
use serde_json::{Map, Value, json};
use sqlx::{PgConnection, Row, postgres::PgRow};

use super::{AppState, guard::csrf_guarded};
use crate::{
    audit::{self, Actor, AuditEntry},
    auth::{permissions::Action, session::AuthUser},
    domain::{
        duplicates::normalize_name,
        entry_rules::{MergeEntryLike, fill_blanks, merge_conflicts},
        people_order::{LAST_SCHOOL, order_by},
        people_rank::{RankablePerson, parse_query, score_person},
        round_label::{RoundLabelParts, round_label_parts},
    },
    error::ApiError,
    http::ok,
};

pub fn routes() -> Router<AppState> {
    csrf_guarded(
        Router::new()
            .route("/api/people/update-person", post(update_person))
            .route("/api/people/search-people-for-merge", get(search_people_for_merge))
            .route("/api/people/merge-people", post(merge_people))
            .route("/api/people/list-people", get(list_people))
            .route("/api/people/get-person-profile", get(get_person_profile))
            .route("/api/people/search-people-basic", get(search_people_basic))
            .route("/api/people/preview-merge", get(preview_merge))
            .route("/api/people/person-brief", get(person_brief))
            .route("/api/people-search/search-people", get(search_people))
            .route("/api/people-search/get-person-match", get(get_person_match))
            .route("/api/people-search/search-schools", get(search_schools))
            .route("/api/people-search/duplicate-candidates", get(duplicate_candidates)),
    )
}

type Q = Query<HashMap<String, String>>;

// ───────────────────────── helpers ─────────────────────────

fn jslen(s: &str) -> usize {
    s.encode_utf16().count()
}

fn invalid(keys: &[&str]) -> ApiError {
    ApiError::Invalid(keys.iter().map(|k| (k.to_string(), "invalid".to_string())).collect())
}

fn actor(u: &AuthUser) -> Actor {
    Actor { kind: "user", id: Some(u.id.clone()), name: Some(u.name.clone()) }
}

/// Escape `%`, `_` and `\` so user text is matched literally by LIKE/ILIKE.
fn like_escape(s: &str) -> String {
    let mut o = String::with_capacity(s.len());
    for c in s.chars() {
        if matches!(c, '\\' | '%' | '_') {
            o.push('\\');
        }
        o.push(c);
    }
    o
}

fn contains_pat(s: &str) -> String {
    format!("%{}%", like_escape(s))
}

fn required<'a>(q: &'a HashMap<String, String>, key: &str) -> Result<&'a str, ApiError> {
    q.get(key).map(String::as_str).filter(|s| !s.is_empty()).ok_or_else(|| invalid(&[key]))
}

/// Optional integer query parameter in `min..=max`, default when absent.
fn int_param(q: &HashMap<String, String>, key: &str, default: i64, min: i64, max: i64) -> Result<i64, ApiError> {
    match q.get(key).map(|s| s.trim()).filter(|s| !s.is_empty()) {
        None => Ok(default),
        Some(s) => s.parse::<i64>().ok().filter(|n| (min..=max).contains(n)).ok_or_else(|| invalid(&[key])),
    }
}

fn parse_iso_date(s: &str) -> Option<NaiveDate> {
    let b = s.as_bytes();
    let shape = b.len() == 10 && b.iter().enumerate().all(|(i, c)| if i == 4 || i == 7 { *c == b'-' } else { c.is_ascii_digit() });
    if shape { NaiveDate::parse_from_str(s, "%Y-%m-%d").ok() } else { None }
}

/// The edition the staff user is working in: `cm_edition` cookie, else newest non-archived, else newest.
async fn current_edition(c: &mut PgConnection, jar: &CookieJar) -> Result<Option<String>, sqlx::Error> {
    if let Some(ck) = jar.get("cm_edition")
        && let Some(id) = sqlx::query_scalar::<_, String>(r#"SELECT id FROM "Edition" WHERE id=$1"#).bind(ck.value()).fetch_optional(&mut *c).await?
    {
        return Ok(Some(id));
    }
    let ids: Vec<(String, String)> = sqlx::query_as(r#"SELECT id, status::text FROM "Edition" ORDER BY year DESC"#).fetch_all(c).await?;
    Ok(ids.iter().find(|e| e.1 != "ARCHIVED").or(ids.first()).map(|e| e.0.clone()))
}

// ───────────────────────── update-person ─────────────────────────

const OPT_FIELDS: [&str; 8] = ["firstNameTa", "lastNameTa", "phone", "email", "address", "guardianName", "guardianPhone", "notes"];

/// zod `z.string().trim().max(300).optional().transform(v => v || null)`; null is tolerated as "no value".
fn opt300(v: &Value, key: &str) -> Result<Option<String>, ()> {
    match v.get(key) {
        None | Some(Value::Null) => Ok(None),
        Some(Value::String(s)) => {
            let t = s.trim();
            if jslen(t) > 300 { Err(()) } else if t.is_empty() { Ok(None) } else { Ok(Some(t.to_string())) }
        }
        _ => Err(()),
    }
}

fn req_name(v: &Value, key: &str) -> Option<String> {
    v.get(key).and_then(Value::as_str).map(|s| s.trim().to_string()).filter(|s| !s.is_empty() && jslen(s) <= 100)
}

async fn update_person(State(st): State<AppState>, user: AuthUser, Json(body): Json<Value>) -> Result<Json<Value>, ApiError> {
    user.require(Action::RegistrationWrite)?;
    let mut bad: Vec<&str> = Vec::new();
    let id = body.get("id").and_then(Value::as_str).filter(|s| !s.is_empty()).map(str::to_string);
    if id.is_none() {
        bad.push("id");
    }
    let first = req_name(&body, "firstName");
    if first.is_none() {
        bad.push("firstName");
    }
    let last = req_name(&body, "lastName");
    if last.is_none() {
        bad.push("lastName");
    }
    let dob = body.get("dateOfBirth").and_then(Value::as_str).and_then(parse_iso_date);
    if dob.is_none() {
        bad.push("dateOfBirth");
    }
    let mut opts: Vec<Option<String>> = Vec::new();
    for f in OPT_FIELDS {
        match opt300(&body, f) {
            Ok(v) => opts.push(v),
            Err(()) => bad.push(f),
        }
    }
    if !bad.is_empty() {
        return Err(invalid(&bad));
    }
    let (id, first, last, dob) = (id.unwrap(), first.unwrap(), last.unwrap(), dob.unwrap());

    let mut tx = st.db.begin().await?;
    let before: Value = sqlx::query_scalar(
        r#"SELECT to_jsonb(p) || jsonb_build_object(
               'createdAt', to_char(p."createdAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
               'updatedAt', to_char(p."updatedAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
           FROM "Person" p WHERE p.id = $1 FOR UPDATE"#,
    )
    .bind(&id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or(ApiError::NotFound)?;
    sqlx::query(
        r#"UPDATE "Person" SET "firstName"=$2, "lastName"=$3, "firstNameTa"=$4, "lastNameTa"=$5, "dateOfBirth"=$6,
             phone=$7, email=$8, address=$9, "guardianName"=$10, "guardianPhone"=$11, notes=$12,
             "firstNameNorm"=$13, "lastNameNorm"=$14, "updatedAt"=now()
           WHERE id=$1"#,
    )
    .bind(&id)
    .bind(&first)
    .bind(&last)
    .bind(&opts[0])
    .bind(&opts[1])
    .bind(dob)
    .bind(&opts[2])
    .bind(&opts[3])
    .bind(&opts[4])
    .bind(&opts[5])
    .bind(&opts[6])
    .bind(&opts[7])
    .bind(normalize_name(&first))
    .bind(normalize_name(&last))
    .execute(&mut *tx)
    .await?;
    let after = json!({
        "firstName": first, "lastName": last, "firstNameTa": opts[0], "lastNameTa": opts[1],
        "phone": opts[2], "email": opts[3], "address": opts[4], "guardianName": opts[5], "guardianPhone": opts[6], "notes": opts[7],
        "dateOfBirth": format!("{dob}T00:00:00.000Z"),
    });
    audit::write(
        &mut tx,
        AuditEntry {
            actor: actor(&user),
            action: "person.update",
            entity_type: "Person",
            entity_id: &id,
            edition_id: None,
            before: Some(before),
            after: Some(after),
            reason: None,
            ip: None,
        },
    )
    .await?;
    tx.commit().await?;
    Ok(ok())
}

// ───────────────────────── search (list / basic / merge picker) ─────────────────────────

/// Fixed WHERE for `personWhere(q)`; all user input is bound.
/// $1 enabled, $2 ILIKE pattern, $3 phone (whitespace removed), $4 per-word ILIKE patterns (null unless 2+ words), $5 date of birth.
const PERSON_WHERE: &str = r#"(NOT $1::bool OR (
    p."personCode" ILIKE $2 OR strpos(coalesce(p.phone, ''), $3) > 0
    OR p."firstName" ILIKE $2 OR p."lastName" ILIKE $2 OR p."firstNameTa" ILIKE $2 OR p."lastNameTa" ILIKE $2
    OR ($4::text[] IS NOT NULL AND NOT EXISTS (SELECT 1 FROM unnest($4::text[]) w WHERE NOT (p."firstName" ILIKE w OR p."lastName" ILIKE w)))
    OR ($5::date IS NOT NULL AND p."dateOfBirth" = $5::date)))"#;

struct PersonFilter {
    on: bool,
    pat: String,
    phone: String,
    words: Option<Vec<String>>,
    dob: Option<NaiveDate>,
}

fn person_filter(q: &str) -> PersonFilter {
    let s = q.trim();
    let parts: Vec<&str> = s.split_whitespace().collect();
    PersonFilter {
        on: !s.is_empty(),
        pat: contains_pat(s),
        phone: s.split_whitespace().collect::<String>(),
        words: if parts.len() > 1 { Some(parts.iter().map(|p| contains_pat(p)).collect()) } else { None },
        dob: parse_iso_date(s),
    }
}

fn brief_json(r: &PgRow) -> Value {
    json!({
        "id": r.get::<String, _>("id"), "personCode": r.get::<String, _>("personCode"),
        "firstName": r.get::<String, _>("firstName"), "lastName": r.get::<String, _>("lastName"),
        "firstNameTa": r.get::<Option<String>, _>("firstNameTa"), "lastNameTa": r.get::<Option<String>, _>("lastNameTa"),
        "dateOfBirth": r.get::<String, _>("dob"), "entryCount": r.get::<i64, _>("entryCount"),
    })
}

const BRIEF_COLS: &str = r#"p.id, p."personCode", p."firstName", p."lastName", p."firstNameTa", p."lastNameTa", p."dateOfBirth"::text AS dob,
    (SELECT count(*) FROM "Entry" e WHERE e."personId" = p.id) AS "entryCount""#;

async fn basic_search(st: &AppState, q: &str, limit: i64) -> Result<Vec<Value>, ApiError> {
    let f = person_filter(q);
    let sql = format!(r#"SELECT {BRIEF_COLS} FROM "Person" p WHERE {PERSON_WHERE} ORDER BY p."lastNameNorm" ASC, p."firstNameNorm" ASC, p.id ASC LIMIT $6"#);
    let rows = sqlx::query(sqlx::AssertSqlSafe(sql)).bind(f.on).bind(&f.pat).bind(&f.phone).bind(&f.words).bind(f.dob).bind(limit).fetch_all(&st.db).await?;
    Ok(rows.iter().map(brief_json).collect())
}

async fn search_people_basic(State(st): State<AppState>, user: AuthUser, Query(q): Q) -> Result<Json<Value>, ApiError> {
    user.require(Action::RegistrationWrite)?;
    let limit = int_param(&q, "limit", 8, 1, 50)?;
    let text = q.get("q").ok_or_else(|| invalid(&["q"]))?;
    Ok(Json(json!({ "items": basic_search(&st, text, limit).await? })))
}

async fn search_people_for_merge(State(st): State<AppState>, user: AuthUser, Query(q): Q) -> Result<Json<Value>, ApiError> {
    user.require(Action::UsersManage)?;
    let t = q.get("q").map(|s| s.trim()).unwrap_or("");
    let n = jslen(t);
    if !(2..=100).contains(&n) {
        return Ok(Json(json!({ "items": [] })));
    }
    Ok(Json(json!({ "items": basic_search(&st, t, 8).await? })))
}

const PAGE_FALLBACK: i64 = 50;

async fn list_people(State(st): State<AppState>, user: AuthUser, Query(q): Q) -> Result<Json<Value>, ApiError> {
    user.require(Action::RegistrationWrite)?;
    let page = int_param(&q, "page", 1, 1, 1_000_000)?;
    let size = int_param(&q, "pageSize", PAGE_FALLBACK, 1, 200)?;
    let f = person_filter(q.get("q").map(String::as_str).unwrap_or(""));
    let school = q.get("school").map(|s| s.trim()).filter(|s| !s.is_empty());
    let year = q.get("year").and_then(|s| s.parse::<i32>().ok());
    let order = order_by(q.get("sort").map(String::as_str).unwrap_or(""), q.get("dir").is_some_and(|d| d == "desc"));
    // $6 last school, $7 year taken part; both off when null.
    let wanted = format!(
        r#"{PERSON_WHERE} AND ($6::text IS NULL OR {LAST_SCHOOL} = $6)
           AND ($7::int IS NULL OR EXISTS (SELECT 1 FROM "Entry" e JOIN "Edition" ed ON ed.id = e."editionId"
                WHERE e."personId" = p.id AND e.status::text = 'REGISTERED' AND ed.year = $7))"#
    );
    let total: i64 = sqlx::query_scalar(sqlx::AssertSqlSafe(format!(r#"SELECT count(*) FROM "Person" p WHERE {wanted}"#)))
        .bind(f.on).bind(&f.pat).bind(&f.phone).bind(&f.words).bind(f.dob).bind(school).bind(year)
        .fetch_one(&st.db).await?;
    let sql = format!(
        r#"SELECT p.id, p."personCode", p."firstName", p."lastName", p."firstNameTa", p."lastNameTa", p."dateOfBirth"::text AS dob, p.phone
           FROM "Person" p WHERE {wanted} ORDER BY {order} LIMIT $8 OFFSET $9"#
    );
    let rows = sqlx::query(sqlx::AssertSqlSafe(sql)).bind(f.on).bind(&f.pat).bind(&f.phone).bind(&f.words).bind(f.dob).bind(school).bind(year).bind(size).bind((page - 1) * size).fetch_all(&st.db).await?;
    let schools: Vec<String> = sqlx::query_scalar(r#"SELECT DISTINCT school FROM "Entry" ORDER BY school"#).fetch_all(&st.db).await?;
    let all_years: Vec<i32> = sqlx::query_scalar(r#"SELECT DISTINCT ed.year FROM "Entry" e JOIN "Edition" ed ON ed.id = e."editionId" ORDER BY ed.year DESC"#).fetch_all(&st.db).await?;
    let ids: Vec<String> = rows.iter().map(|r| r.get("id")).collect();
    let ents = sqlx::query(
        r#"SELECT e."personId", e.school, e.status::text AS status, ed.year FROM "Entry" e JOIN "Edition" ed ON ed.id = e."editionId"
           WHERE e."personId" = ANY($1) ORDER BY ed.year DESC, e.id"#,
    )
    .bind(&ids)
    .fetch_all(&st.db)
    .await?;
    let mut by: HashMap<String, Vec<(String, String, i32)>> = HashMap::new();
    for e in &ents {
        by.entry(e.get("personId")).or_default().push((e.get("school"), e.get("status"), e.get("year")));
    }
    let items: Vec<Value> = rows
        .iter()
        .map(|r| {
            let id: String = r.get("id");
            let es = by.get(&id).map(Vec::as_slice).unwrap_or(&[]);
            let mut seen = HashSet::new();
            let years: Vec<i32> = es.iter().filter(|e| e.1 == "REGISTERED").map(|e| e.2).filter(|y| seen.insert(*y)).collect();
            json!({
                "id": id, "personCode": r.get::<String, _>("personCode"), "firstName": r.get::<String, _>("firstName"), "lastName": r.get::<String, _>("lastName"),
                "firstNameTa": r.get::<Option<String>, _>("firstNameTa"), "lastNameTa": r.get::<Option<String>, _>("lastNameTa"),
                "dateOfBirth": r.get::<String, _>("dob"), "phone": r.get::<Option<String>, _>("phone"),
                "lastSchool": es.first().map(|e| e.0.clone()), "years": years,
            })
        })
        .collect();
    Ok(Json(json!({ "items": items, "total": total, "pageCount": ((total + size - 1) / size).max(1), "options": { "schools": schools, "years": all_years } })))
}

async fn person_brief(State(st): State<AppState>, user: AuthUser, Query(q): Q) -> Result<Json<Value>, ApiError> {
    user.require(Action::RegistrationWrite)?;
    let id = required(&q, "id")?;
    let row = sqlx::query(sqlx::AssertSqlSafe(format!(r#"SELECT {BRIEF_COLS} FROM "Person" p WHERE p.id = $1"#))).bind(id).fetch_optional(&st.db).await?.ok_or(ApiError::NotFound)?;
    Ok(Json(brief_json(&row)))
}

// ───────────────────────── profile ─────────────────────────

async fn get_person_profile(State(st): State<AppState>, user: AuthUser, Query(q): Q) -> Result<Json<Value>, ApiError> {
    user.require(Action::RegistrationWrite)?;
    let id = required(&q, "id")?;
    let p = sqlx::query(
        r#"SELECT id, "personCode", "firstName", "lastName", "firstNameTa", "lastNameTa", "dateOfBirth"::text AS dob, phone, email, address, "guardianName", "guardianPhone", notes
           FROM "Person" WHERE id = $1"#,
    )
    .bind(id)
    .fetch_optional(&st.db)
    .await?
    .ok_or(ApiError::NotFound)?;

    let entries = sqlx::query(
        r#"SELECT e.id, e."indexNumber", e.school, e.grade, e.status::text AS status,
                  ed.id AS ed_id, ed.year, ed.name AS ed_name, ed."nameTa" AS ed_name_ta,
                  ac.code AS ac_code, ac.name AS ac_name, ac."nameTa" AS ac_name_ta
           FROM "Entry" e JOIN "Edition" ed ON ed.id = e."editionId" JOIN "AgeCategory" ac ON ac.id = e."ageCategoryId"
           WHERE e."personId" = $1 ORDER BY ed.year DESC, e.id"#,
    )
    .bind(id)
    .fetch_all(&st.db)
    .await?;
    let eids: Vec<String> = entries.iter().map(|r| r.get("id")).collect();
    let certs = sqlx::query(r#"SELECT id, serial, kind::text AS kind, place, "participationId", "entryId" FROM "Certificate" WHERE "entryId" = ANY($1) ORDER BY id"#)
        .bind(&eids)
        .fetch_all(&st.db)
        .await?;
    let parts = sqlx::query(
        r#"SELECT pt.id, pt."entryId", pt.withdrawn, c.id AS c_id, c.name AS c_name, c."nameTa" AS c_name_ta, a.place
           FROM "Participation" pt JOIN "Competition" c ON c.id = pt."competitionId" LEFT JOIN "Award" a ON a."participationId" = pt.id
           WHERE pt."entryId" = ANY($1) ORDER BY pt.id"#,
    )
    .bind(&eids)
    .fetch_all(&st.db)
    .await?;
    let pids: Vec<String> = parts.iter().map(|r| r.get("id")).collect();
    // Furthest round (highest sequence) that has a computed result, per participation.
    let seats = sqlx::query(
        r#"SELECT DISTINCT ON (s."participationId") s."participationId", r.stage::text AS stage, r.sequence, rr.rank, rr.average::float8 AS average
           FROM "RoundSeat" s JOIN "Round" r ON r.id = s."roundId" JOIN "RoundResult" rr ON rr."seatId" = s.id
           WHERE s."participationId" = ANY($1) ORDER BY s."participationId", r.sequence DESC, s.id"#,
    )
    .bind(&pids)
    .fetch_all(&st.db)
    .await?;
    let mut last: HashMap<String, Value> = HashMap::new();
    for s in &seats {
        let label = round_label(&user.locale, &s.get::<String, _>("stage"), s.get::<i32, _>("sequence") as i64);
        last.insert(
            s.get("participationId"),
            json!({ "round": label, "rank": s.get::<Option<i32>, _>("rank"), "average": s.get::<f64, _>("average") }),
        );
    }
    let entries_json: Vec<Value> = entries
        .iter()
        .map(|e| {
            let eid: String = e.get("id");
            let certificates: Vec<Value> = certs
                .iter()
                .filter(|c| c.get::<String, _>("entryId") == eid)
                .map(|c| json!({ "id": c.get::<String, _>("id"), "serial": c.get::<String, _>("serial"), "kind": c.get::<String, _>("kind"), "place": c.get::<Option<i32>, _>("place"), "participationId": c.get::<Option<String>, _>("participationId") }))
                .collect();
            let competitions: Vec<Value> = parts
                .iter()
                .filter(|pt| pt.get::<String, _>("entryId") == eid)
                .map(|pt| {
                    let pid: String = pt.get("id");
                    json!({
                        "id": pid, "withdrawn": pt.get::<bool, _>("withdrawn"),
                        "competition": { "id": pt.get::<String, _>("c_id"), "name": pt.get::<String, _>("c_name"), "nameTa": pt.get::<Option<String>, _>("c_name_ta") },
                        "place": pt.get::<Option<i32>, _>("place"),
                        "result": last.get(&pid).cloned().unwrap_or(Value::Null),
                    })
                })
                .collect();
            json!({
                "id": eid, "indexNumber": e.get::<String, _>("indexNumber"), "school": e.get::<String, _>("school"), "grade": e.get::<String, _>("grade"), "status": e.get::<String, _>("status"),
                "edition": { "id": e.get::<String, _>("ed_id"), "year": e.get::<i32, _>("year"), "name": e.get::<String, _>("ed_name"), "nameTa": e.get::<Option<String>, _>("ed_name_ta") },
                "category": { "code": e.get::<String, _>("ac_code"), "name": e.get::<String, _>("ac_name"), "nameTa": e.get::<Option<String>, _>("ac_name_ta") },
                "certificates": certificates, "competitions": competitions,
            })
        })
        .collect();
    Ok(Json(json!({
        "id": p.get::<String, _>("id"), "personCode": p.get::<String, _>("personCode"), "firstName": p.get::<String, _>("firstName"), "lastName": p.get::<String, _>("lastName"),
        "firstNameTa": p.get::<Option<String>, _>("firstNameTa"), "lastNameTa": p.get::<Option<String>, _>("lastNameTa"), "dateOfBirth": p.get::<String, _>("dob"),
        "phone": p.get::<Option<String>, _>("phone"), "email": p.get::<Option<String>, _>("email"), "address": p.get::<Option<String>, _>("address"),
        "guardianName": p.get::<Option<String>, _>("guardianName"), "guardianPhone": p.get::<Option<String>, _>("guardianPhone"), "notes": p.get::<Option<String>, _>("notes"),
        "entries": entries_json,
    })))
}

/// Localised round name (messages/{en,ta}/common.json `round.*`).
fn round_label(locale: &str, stage: &str, sequence: i64) -> String {
    let ta = locale == "ta";
    match round_label_parts(stage, sequence) {
        RoundLabelParts::Final => if ta { "இறுதி" } else { "Final" }.to_string(),
        RoundLabelParts::Single => if ta { "ஒற்றைச் சுற்று" } else { "Single round" }.to_string(),
        RoundLabelParts::Heat { letter } => if ta { format!("சுற்று {letter}") } else { format!("Heat {letter}") },
    }
}

// ───────────────────────── merge ─────────────────────────

struct MergePerson {
    row: PgRow,
    /// (entry id, edition id, year, index number, school, category code, status)
    entries: Vec<PgRow>,
}

async fn load_merge_person(c: &mut PgConnection, id: &str, lock: bool) -> Result<Option<MergePerson>, sqlx::Error> {
    let sql = format!(
        r#"SELECT id, "personCode", "firstName", "lastName", "firstNameTa", "lastNameTa", "dateOfBirth"::text AS dob, phone, email, address,
                  "guardianName", "guardianPhone", notes,
                  (SELECT count(*) FROM "Entry" e WHERE e."personId" = "Person".id) AS "entryCount"
           FROM "Person" WHERE id = $1{}"#,
        if lock { " FOR UPDATE" } else { "" }
    );
    let Some(row) = sqlx::query(sqlx::AssertSqlSafe(sql)).bind(id).fetch_optional(&mut *c).await? else { return Ok(None) };
    let entries = sqlx::query(
        r#"SELECT e.id, e."editionId", ed.year, e."indexNumber", e.school, ac.code AS category, e.status::text AS status
           FROM "Entry" e JOIN "Edition" ed ON ed.id = e."editionId" JOIN "AgeCategory" ac ON ac.id = e."ageCategoryId"
           WHERE e."personId" = $1 ORDER BY ed.year DESC, e.id"#,
    )
    .bind(id)
    .fetch_all(c)
    .await?;
    Ok(Some(MergePerson { row, entries }))
}

impl MergePerson {
    fn like(&self) -> Vec<MergeEntryLike> {
        self.entries.iter().map(|e| MergeEntryLike { edition_id: e.get("editionId") }).collect()
    }
    fn side(&self) -> Value {
        let mut v = brief_json(&self.row);
        v["phone"] = json!(self.row.get::<Option<String>, _>("phone"));
        v["email"] = json!(self.row.get::<Option<String>, _>("email"));
        v["entries"] = Value::Array(
            self.entries
                .iter()
                .map(|e| json!({ "id": e.get::<String, _>("id"), "year": e.get::<i32, _>("year"), "editionId": e.get::<String, _>("editionId"), "indexNumber": e.get::<String, _>("indexNumber"), "school": e.get::<String, _>("school"), "category": e.get::<String, _>("category"), "status": e.get::<String, _>("status") }))
                .collect(),
        );
        v
    }
}

/// Years (ascending, as listed on the removed person) of editions where both people have an entry.
fn conflict_years(keep: &MergePerson, remove: &MergePerson) -> Vec<i32> {
    let ids: HashSet<String> = merge_conflicts(&keep.like(), &remove.like()).into_iter().collect();
    remove.entries.iter().filter(|e| ids.contains(&e.get::<String, _>("editionId"))).map(|e| e.get::<i32, _>("year")).collect()
}

async fn preview_merge(State(st): State<AppState>, user: AuthUser, Query(q): Q) -> Result<Json<Value>, ApiError> {
    user.require(Action::UsersManage)?;
    let (keep_id, remove_id) = (required(&q, "keepId")?, required(&q, "removeId")?);
    if keep_id == remove_id {
        return Ok(Json(json!({ "error": "same" })));
    }
    let mut c = st.db.acquire().await?;
    let (Some(keep), Some(remove)) = (load_merge_person(&mut c, keep_id, false).await?, load_merge_person(&mut c, remove_id, false).await?) else {
        return Ok(Json(json!({ "error": "missing" })));
    };
    let years = conflict_years(&keep, &remove);
    Ok(Json(json!({ "error": null, "keep": keep.side(), "remove": remove.side(), "conflictYears": years })))
}

async fn merge_people(State(st): State<AppState>, user: AuthUser, Json(body): Json<Value>) -> Result<Response, ApiError> {
    user.require(Action::UsersManage)?;
    let get = |k: &str| body.get(k).and_then(Value::as_str).filter(|s| !s.is_empty()).map(str::to_string);
    let (Some(keep_id), Some(remove_id)) = (get("keepId"), get("removeId")) else { return Err(invalid(&["keepId", "removeId"])) };
    if keep_id == remove_id {
        return Err(invalid(&["removeId"]));
    }
    let mut tx = st.db.begin().await?;
    // Lock both people in a stable order so concurrent merges cannot deadlock.
    let (first, second) = if keep_id < remove_id { (&keep_id, &remove_id) } else { (&remove_id, &keep_id) };
    let a = load_merge_person(&mut tx, first, true).await?;
    let b = load_merge_person(&mut tx, second, true).await?;
    let (keep, remove) = if keep_id < remove_id { (a, b) } else { (b, a) };
    let (Some(keep), Some(remove)) = (keep, remove) else { return Err(ApiError::NotFound) };

    let years = conflict_years(&keep, &remove);
    if !merge_conflicts(&keep.like(), &remove.like()).is_empty() {
        return Ok((StatusCode::CONFLICT, Json(json!({ "ok": false, "error": "mergeConflict", "conflictYears": years }))).into_response());
    }
    let entry_ids: Vec<String> = remove.entries.iter().map(|e| e.get("id")).collect();
    sqlx::query(r#"UPDATE "Entry" SET "personId" = $1, "updatedAt" = now() WHERE "personId" = $2"#).bind(&keep_id).bind(&remove_id).execute(&mut *tx).await?;

    let pick = |p: &MergePerson| -> Map<String, Value> { OPT_FIELDS.iter().map(|f| (f.to_string(), json!(p.row.get::<Option<String>, _>(*f)))).collect() };
    let fill = fill_blanks(&pick(&keep), &pick(&remove), &OPT_FIELDS);
    if !fill.is_empty() {
        let v = |f: &str| fill.get(f).and_then(Value::as_str).map(str::to_string);
        sqlx::query(
            r#"UPDATE "Person" SET "firstNameTa" = COALESCE($2, "firstNameTa"), "lastNameTa" = COALESCE($3, "lastNameTa"), phone = COALESCE($4, phone),
                 email = COALESCE($5, email), address = COALESCE($6, address), "guardianName" = COALESCE($7, "guardianName"),
                 "guardianPhone" = COALESCE($8, "guardianPhone"), notes = COALESCE($9, notes), "updatedAt" = now() WHERE id = $1"#,
        )
        .bind(&keep_id)
        .bind(v("firstNameTa")).bind(v("lastNameTa")).bind(v("phone")).bind(v("email")).bind(v("address"))
        .bind(v("guardianName")).bind(v("guardianPhone")).bind(v("notes"))
        .execute(&mut *tx)
        .await?;
    }
    sqlx::query(r#"DELETE FROM "Person" WHERE id = $1"#).bind(&remove_id).execute(&mut *tx).await?;
    let filled: Vec<&str> = OPT_FIELDS.iter().copied().filter(|f| fill.contains_key(*f)).collect();
    let r = &remove.row;
    audit::write(
        &mut tx,
        AuditEntry {
            actor: actor(&user),
            action: "person.merge",
            entity_type: "Person",
            entity_id: &keep_id,
            edition_id: None,
            before: Some(json!({ "removed": {
                "id": r.get::<String, _>("id"), "personCode": r.get::<String, _>("personCode"), "firstName": r.get::<String, _>("firstName"),
                "lastName": r.get::<String, _>("lastName"), "dateOfBirth": r.get::<String, _>("dob") } })),
            after: Some(json!({ "keptPersonCode": keep.row.get::<String, _>("personCode"), "movedEntryIds": entry_ids, "filledFields": filled })),
            reason: None,
            ip: None,
        },
    )
    .await?;
    tx.commit().await?;
    Ok(Json(json!({ "ok": true, "moved": entry_ids.len() })).into_response())
}

// ───────────────────────── people-search ─────────────────────────

const DETAIL_COLS: &str = r#"p.id, p."personCode", p."firstName", p."lastName", p."firstNameTa", p."lastNameTa", p."dateOfBirth"::text AS dob,
    p.phone, p."guardianName", p."guardianPhone", p.address, p."firstNameNorm", p."lastNameNorm""#;

fn details_json(r: &PgRow) -> Value {
    json!({
        "id": r.get::<String, _>("id"), "personCode": r.get::<String, _>("personCode"), "firstName": r.get::<String, _>("firstName"), "lastName": r.get::<String, _>("lastName"),
        "firstNameTa": r.get::<Option<String>, _>("firstNameTa"), "lastNameTa": r.get::<Option<String>, _>("lastNameTa"), "dateOfBirth": r.get::<String, _>("dob"),
        "phone": r.get::<Option<String>, _>("phone"), "guardianName": r.get::<Option<String>, _>("guardianName"),
        "guardianPhone": r.get::<Option<String>, _>("guardianPhone"), "address": r.get::<Option<String>, _>("address"),
    })
}

/// person id -> (last entry from another edition, registration in `edition_id`)
async fn attach_history(c: &mut PgConnection, ids: &[String], edition_id: Option<&str>) -> Result<HashMap<String, (Value, Value)>, sqlx::Error> {
    let mut out: HashMap<String, (Value, Value)> = ids.iter().map(|i| (i.clone(), (Value::Null, Value::Null))).collect();
    if ids.is_empty() {
        return Ok(out);
    }
    let rows = sqlx::query(
        r#"SELECT e.id, e."personId", e."editionId", e."indexNumber", e.school, e.grade, ed.year, ac.name AS cat, ac."nameTa" AS cat_ta
           FROM "Entry" e JOIN "Edition" ed ON ed.id = e."editionId" JOIN "AgeCategory" ac ON ac.id = e."ageCategoryId"
           WHERE e."personId" = ANY($1) ORDER BY ed.year DESC, e.id"#,
    )
    .bind(ids)
    .fetch_all(c)
    .await?;
    for e in rows {
        let slot = out.get_mut(&e.get::<String, _>("personId")).expect("seeded");
        if Some(e.get::<String, _>("editionId").as_str()) == edition_id {
            slot.1 = json!({ "entryId": e.get::<String, _>("id"), "indexNumber": e.get::<String, _>("indexNumber") });
        } else if slot.0.is_null() {
            slot.0 = json!({ "year": e.get::<i32, _>("year"), "school": e.get::<String, _>("school"), "grade": e.get::<String, _>("grade"),
                "categoryName": e.get::<String, _>("cat"), "categoryNameTa": e.get::<Option<String>, _>("cat_ta") });
        }
    }
    Ok(out)
}

fn match_json(r: &PgRow, score: i32, hist: &(Value, Value)) -> Value {
    let mut v = details_json(r);
    v["score"] = json!(score);
    v["last"] = hist.0.clone();
    v["registered"] = hist.1.clone();
    v
}

async fn search_people(State(st): State<AppState>, user: AuthUser, jar: CookieJar, Query(q): Q) -> Result<Json<Value>, ApiError> {
    user.require(Action::RegistrationWrite)?;
    let limit = int_param(&q, "limit", 8, 1, 50)?;
    let text = q.get("query").ok_or_else(|| invalid(&["query"]))?;
    let pq = parse_query(text);
    if jslen(&pq.raw) < 2 {
        return Ok(Json(json!({ "items": [] })));
    }
    let dob = pq.dob.as_deref().and_then(parse_iso_date);
    let phone_on = pq.digits.len() >= 4;
    let raw_alt = if phone_on && pq.digits != pq.raw { Some(pq.raw.clone()) } else { None };
    let tokens_on = !pq.tokens.is_empty() && pq.code.is_none() && pq.dob.is_none();
    if pq.code.is_none() && dob.is_none() && !phone_on && !tokens_on {
        return Ok(Json(json!({ "items": [] })));
    }
    let pats: Vec<String> = pq.tokens.iter().map(|t| contains_pat(t)).collect();
    // $1 code, $2 dob, $3 digits (>=4 chars, else null), $4 raw phone text, $5 tokens, $6 token patterns (null unless tokens apply)
    let sql = format!(
        r#"SELECT {DETAIL_COLS} FROM "Person" p WHERE
             ($1::text IS NOT NULL AND p."personCode" = $1)
             OR ($2::date IS NOT NULL AND p."dateOfBirth" = $2::date)
             OR ($3::text IS NOT NULL AND (strpos(coalesce(p.phone, ''), $3) > 0 OR strpos(coalesce(p."guardianPhone", ''), $3) > 0))
             OR ($4::text IS NOT NULL AND (strpos(coalesce(p.phone, ''), $4) > 0 OR strpos(coalesce(p."guardianPhone", ''), $4) > 0))
             OR ($5::text[] IS NOT NULL AND NOT EXISTS (
                  SELECT 1 FROM unnest($5::text[], $6::text[]) AS t(tok, pat)
                  WHERE NOT (strpos(p."firstNameNorm", t.tok) > 0 OR strpos(p."lastNameNorm", t.tok) > 0
                             OR coalesce(p."firstNameTa" ILIKE t.pat, false) OR coalesce(p."lastNameTa" ILIKE t.pat, false))))
           ORDER BY p."lastNameNorm", p.id LIMIT $7"#
    );
    let rows = sqlx::query(sqlx::AssertSqlSafe(sql))
        .bind(&pq.code)
        .bind(dob)
        .bind(phone_on.then(|| pq.digits.clone()))
        .bind(raw_alt)
        .bind(tokens_on.then(|| pq.tokens.clone()))
        .bind(tokens_on.then(|| pats.clone()))
        .bind(limit * 4)
        .fetch_all(&st.db)
        .await?;
    let mut ranked: Vec<(i32, &PgRow)> = rows
        .iter()
        .filter_map(|r| {
            let rp = RankablePerson {
                person_code: r.get("personCode"), first_name_norm: r.get("firstNameNorm"), last_name_norm: r.get("lastNameNorm"),
                date_of_birth: r.get("dob"), phone: r.get("phone"), guardian_phone: r.get("guardianPhone"),
            };
            let mut score = score_person(&pq, &rp);
            if score == 0 {
                // Tamil-script matches are not covered by the normalised English fields.
                let ta = format!("{} {}", r.get::<Option<String>, _>("firstNameTa").unwrap_or_default(), r.get::<Option<String>, _>("lastNameTa").unwrap_or_default()).to_lowercase();
                if !pq.tokens.is_empty() && pq.tokens.iter().all(|t| ta.contains(t.as_str())) {
                    score = 100;
                }
            }
            (score > 0).then_some((score, r))
        })
        .collect();
    ranked.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| a.1.get::<String, _>("lastNameNorm").cmp(&b.1.get::<String, _>("lastNameNorm"))));
    ranked.truncate(limit as usize);
    let mut c = st.db.acquire().await?;
    let edition = match q.get("editionId").filter(|s| !s.is_empty()) {
        Some(e) => Some(e.clone()),
        None => current_edition(&mut c, &jar).await?,
    };
    let ids: Vec<String> = ranked.iter().map(|r| r.1.get("id")).collect();
    let hist = attach_history(&mut c, &ids, edition.as_deref()).await?;
    let items: Vec<Value> = ranked.iter().map(|(s, r)| match_json(r, *s, &hist[&r.get::<String, _>("id")])).collect();
    Ok(Json(json!({ "items": items })))
}

async fn get_person_match(State(st): State<AppState>, user: AuthUser, jar: CookieJar, Query(q): Q) -> Result<Json<Value>, ApiError> {
    user.require(Action::RegistrationWrite)?;
    let id = required(&q, "id")?;
    let mut c = st.db.acquire().await?;
    let row = sqlx::query(sqlx::AssertSqlSafe(format!(r#"SELECT {DETAIL_COLS} FROM "Person" p WHERE p.id = $1"#))).bind(id).fetch_optional(&mut *c).await?.ok_or(ApiError::NotFound)?;
    let edition = match q.get("editionId").filter(|s| !s.is_empty()) {
        Some(e) => Some(e.clone()),
        None => current_edition(&mut c, &jar).await?,
    };
    let hist = attach_history(&mut c, &[id.to_string()], edition.as_deref()).await?;
    Ok(Json(match_json(&row, 0, &hist[id])))
}

async fn search_schools(State(st): State<AppState>, user: AuthUser, Query(q): Q) -> Result<Json<Value>, ApiError> {
    user.require(Action::RegistrationWrite)?;
    let limit = int_param(&q, "limit", 8, 1, 50)?;
    let text = q.get("query").ok_or_else(|| invalid(&["query"]))?.trim();
    if text.is_empty() {
        return Ok(Json(json!({ "items": [] })));
    }
    let rows: Vec<String> = sqlx::query_scalar(
        r#"SELECT school FROM "Entry" WHERE school ILIKE $1 GROUP BY school ORDER BY count(school) DESC, school ASC LIMIT $2"#,
    )
    .bind(contains_pat(text))
    .bind(limit)
    .fetch_all(&st.db)
    .await?;
    Ok(Json(json!({ "items": rows })))
}

async fn duplicate_candidates(State(st): State<AppState>, user: AuthUser, Query(q): Q) -> Result<Json<Value>, ApiError> {
    user.require(Action::RegistrationWrite)?;
    required(&q, "firstName")?;
    required(&q, "lastName")?;
    let dob = match q.get("dateOfBirth").map(|s| s.trim()).filter(|s| !s.is_empty()) {
        None => None,
        Some(s) => Some(parse_iso_date(s).ok_or_else(|| invalid(&["dateOfBirth"]))?),
    };
    let phone = q.get("phone").map(String::as_str).unwrap_or("");
    let digits: String = phone.chars().filter(char::is_ascii_digit).collect();
    let tail = (digits.len() >= 6).then(|| digits[digits.len() - 6..].to_string());
    let raw = phone.trim();
    let raw_alt = (tail.is_some() && raw != digits).then(|| raw.to_string());
    if dob.is_none() && tail.is_none() {
        return Ok(Json(json!({ "items": [] })));
    }
    let sql = format!(
        r#"SELECT {DETAIL_COLS} FROM "Person" p
           WHERE ($1::date IS NOT NULL AND p."dateOfBirth" = $1::date)
              OR ($2::text IS NOT NULL AND strpos(coalesce(p.phone, ''), $2) > 0)
              OR ($3::text IS NOT NULL AND strpos(coalesce(p.phone, ''), $3) > 0)
           ORDER BY p."lastNameNorm", p.id LIMIT 200"#
    );
    let rows = sqlx::query(sqlx::AssertSqlSafe(sql)).bind(dob).bind(tail).bind(raw_alt).fetch_all(&st.db).await?;
    Ok(Json(json!({ "items": rows.iter().map(details_json).collect::<Vec<_>>() })))
}
