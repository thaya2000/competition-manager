//! Entries: src/server/actions/entries.ts, src/server/queries/entries.ts and src/app/api/export/entries/route.ts.
use std::collections::HashMap;

use axum::{
    Json, Router,
    extract::{Query, State},
    http::{StatusCode, header},
    response::{IntoResponse, Response},
    routing::{get, post},
};
use axum_extra::extract::cookie::CookieJar;
use rust_xlsxwriter::{Format, Workbook, XlsxError};
use serde_json::{Value, json};
use sqlx::{PgConnection, Row};

use super::{
    AppState, actor, allocate_index, current_edition, invalid_paths, jslen, key_err, push_once, scope_of, zid, zid_array, zreq,
};
use crate::{
    audit::{self, AuditEntry},
    auth::{
        permissions::{Action, can},
        session::AuthUser,
    },
    domain::entry_rules::{RoundLike, diff_competitions, is_first_round_seated, locked_changes},
    error::ApiError,
    http::new_id,
};

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/entries/load-entry-detail", get(load_entry_detail))
        .route("/api/entries/get-entry-detail", get(load_entry_detail))
        .route("/api/entries/update-entry", post(update_entry))
        .route("/api/entries/set-entries-status", post(set_entries_status))
        .route("/api/entries/reissue-index-number", post(reissue_index_number))
        .route("/api/entries/list-entries", get(list_entries))
        .route("/api/entries/entry-filter-options", get(entry_filter_options))
        .route("/api/entries/slips", get(slips))
        .route("/api/export/entries", get(export_entries))
}

const TS_FMT: &str = r#"'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'"#;

fn needs_organizer() -> Response {
    key_err(StatusCode::FORBIDDEN, "needsOrganizer")
}

/// competitionId -> first round already seated.
async fn seated_map(c: &mut PgConnection, ids: &[String]) -> Result<HashMap<String, bool>, sqlx::Error> {
    let rows: Vec<(String, i32, String)> =
        sqlx::query_as(r#"SELECT "competitionId", sequence, status::text FROM "Round" WHERE "competitionId" = ANY($1)"#).bind(ids).fetch_all(c).await?;
    let mut by: HashMap<&str, Vec<RoundLike>> = HashMap::new();
    for (cid, seq, st) in &rows {
        by.entry(cid.as_str()).or_default().push(RoundLike { sequence: *seq as i64, status: st.clone() });
    }
    Ok(ids.iter().map(|id| (id.clone(), by.get(id.as_str()).is_some_and(|r| is_first_round_seated(r)))).collect())
}

// ───────────────────────── detail ─────────────────────────

fn id_param(m: &HashMap<String, String>, k: &str) -> Result<String, ApiError> {
    m.get(k).filter(|v| !v.is_empty()).cloned().ok_or_else(|| invalid_paths(vec![k.to_string()]))
}

/// getEntryDetail (queries/entries.ts): `None` when the entry does not exist.
async fn entry_detail(c: &mut PgConnection, entry_id: &str) -> Result<Option<Value>, sqlx::Error> {
    let q = format!(
        r#"SELECT e.id, e."editionId", e."indexNumber", e.status::text AS status, e.source::text AS source, e.school, e.grade, COALESCE(e.notes,'') AS notes,
                  e."certificateLocale", e."ageCategoryId", to_char(e."createdAt", {TS_FMT}) AS created,
                  p.id AS pid, p."personCode", p."firstName", p."lastName", p."firstNameTa", p."lastNameTa", p."dateOfBirth"::text AS dob, p.phone
           FROM "Entry" e JOIN "Person" p ON p.id = e."personId" WHERE e.id=$1"#
    );
    let Some(e) = sqlx::query(sqlx::AssertSqlSafe(q)).bind(entry_id).fetch_optional(&mut *c).await? else { return Ok(None) };
    let edition_id: String = e.get("editionId");
    let comp_ids: Vec<String> = sqlx::query_scalar(r#"SELECT "competitionId" FROM "Participation" WHERE "entryId"=$1 AND NOT withdrawn"#).bind(entry_id).fetch_all(&mut *c).await?;
    let cats = sqlx::query(r#"SELECT id, code, name, "nameTa" FROM "AgeCategory" WHERE "editionId"=$1 ORDER BY "sortOrder", code"#).bind(&edition_id).fetch_all(&mut *c).await?;
    let comps = sqlx::query(
        r#"SELECT c.id, c."ageCategoryId", c.name, c."nameTa" FROM "Competition" c JOIN "AgeCategory" a ON a.id=c."ageCategoryId"
           WHERE a."editionId"=$1 ORDER BY c."sortOrder", c.code"#,
    )
    .bind(&edition_id)
    .fetch_all(&mut *c)
    .await?;
    let rounds: Vec<(String, i32, String)> = sqlx::query_as(
        r#"SELECT r."competitionId", r.sequence, r.status::text FROM "Round" r JOIN "Competition" c ON c.id=r."competitionId"
           JOIN "AgeCategory" a ON a.id=c."ageCategoryId" WHERE a."editionId"=$1"#,
    )
    .bind(&edition_id)
    .fetch_all(&mut *c)
    .await?;
    let mut by: HashMap<&str, Vec<RoundLike>> = HashMap::new();
    for (cid, seq, st) in &rounds {
        by.entry(cid.as_str()).or_default().push(RoundLike { sequence: *seq as i64, status: st.clone() });
    }
    let mut seated = serde_json::Map::new();
    let mut categories = Vec::new();
    for cat in &cats {
        let cid: String = cat.get("id");
        let mut cl = Vec::new();
        for x in comps.iter().filter(|x| x.get::<String, _>("ageCategoryId") == cid) {
            let id: String = x.get("id");
            seated.insert(id.clone(), json!(by.get(id.as_str()).is_some_and(|r| is_first_round_seated(r))));
            cl.push(json!({ "id": id, "name": x.get::<String, _>("name"), "nameTa": x.get::<Option<String>, _>("nameTa") }));
        }
        categories.push(json!({ "id": cid, "code": cat.get::<String, _>("code"), "name": cat.get::<String, _>("name"), "nameTa": cat.get::<Option<String>, _>("nameTa"), "competitions": cl }));
    }
    Ok(Some(json!({
        "id": e.get::<String, _>("id"), "editionId": edition_id, "indexNumber": e.get::<String, _>("indexNumber"),
        "status": e.get::<String, _>("status"), "source": e.get::<String, _>("source"), "school": e.get::<String, _>("school"),
        "grade": e.get::<String, _>("grade"), "notes": e.get::<String, _>("notes"), "certificateLocale": e.get::<String, _>("certificateLocale"),
        "ageCategoryId": e.get::<String, _>("ageCategoryId"), "createdAt": e.get::<String, _>("created"),
        "person": { "id": e.get::<String, _>("pid"), "personCode": e.get::<String, _>("personCode"), "firstName": e.get::<String, _>("firstName"),
            "lastName": e.get::<String, _>("lastName"), "firstNameTa": e.get::<Option<String>, _>("firstNameTa"),
            "lastNameTa": e.get::<Option<String>, _>("lastNameTa"), "dateOfBirth": e.get::<String, _>("dob"), "phone": e.get::<Option<String>, _>("phone") },
        "competitionIds": comp_ids, "categories": categories, "seatedByCompetition": seated,
    })))
}

async fn load_entry_detail(State(s): State<AppState>, user: AuthUser, Query(m): Query<HashMap<String, String>>) -> Result<Json<Value>, ApiError> {
    user.require(Action::RegistrationWrite)?;
    let id = id_param(&m, "entryId")?;
    let mut c = s.db.acquire().await?;
    entry_detail(&mut c, &id).await?.map(Json).ok_or(ApiError::NotFound)
}

// ───────────────────────── update-entry ─────────────────────────

async fn update_entry(State(s): State<AppState>, user: AuthUser, Json(body): Json<Value>) -> Result<Response, ApiError> {
    user.require(Action::RegistrationWrite)?;
    let mut errs = Vec::new();
    let entry_id = zid(&body, "entryId", "entryId", &mut errs).unwrap_or_default();
    let school = zreq(&body, "school", "school", 200, &mut errs).unwrap_or_default();
    let grade = zreq(&body, "grade", "grade", 20, &mut errs).unwrap_or_default();
    let category_id = zid(&body, "ageCategoryId", "ageCategoryId", &mut errs).unwrap_or_default();
    let comp_ids = zid_array(&body, "competitionIds", None, &mut errs);
    let locale = match body.get("certificateLocale").and_then(Value::as_str) {
        Some(l @ ("en" | "ta")) => l.to_string(),
        _ => {
            push_once(&mut errs, "certificateLocale");
            String::new()
        }
    };
    // notes: trimmed, max 1000; "" stays "" in zod but is stored as null (`d.notes || null`). reason keeps "" (stored as given).
    let notes = match body.get("notes") {
        None => None,
        Some(Value::String(n)) if jslen(n.trim()) <= 1000 => Some(n.trim().to_string()),
        _ => {
            push_once(&mut errs, "notes");
            None
        }
    };
    let reason = match body.get("reason") {
        None => None,
        Some(Value::String(r)) if jslen(r.trim()) <= 500 => Some(r.trim().to_string()),
        _ => {
            push_once(&mut errs, "reason");
            None
        }
    };
    if !errs.is_empty() {
        return Err(invalid_paths(errs));
    }
    let notes = notes.filter(|n| !n.is_empty());

    let mut tx = s.db.begin().await?;
    let Some(e) = sqlx::query(r#"SELECT id, "editionId", "personId", school, grade, "ageCategoryId", "certificateLocale", notes FROM "Entry" WHERE id=$1 FOR UPDATE"#)
        .bind(&entry_id)
        .fetch_optional(&mut *tx)
        .await?
    else {
        return Err(ApiError::NotFound);
    };
    let edition_id: String = e.get("editionId");
    // (participation id, competition id, withdrawn, seat count)
    let parts: Vec<(String, String, bool, i64)> = sqlx::query_as(
        r#"SELECT p.id, p."competitionId", p.withdrawn, (SELECT COUNT(*) FROM "RoundSeat" rs WHERE rs."participationId"=p.id) FROM "Participation" p WHERE p."entryId"=$1"#,
    )
    .bind(&entry_id)
    .fetch_all(&mut *tx)
    .await?;

    let comps: Vec<(String, String)> = sqlx::query_as(r#"SELECT id, "ageCategoryId" FROM "Competition" WHERE id = ANY($1)"#).bind(&comp_ids).fetch_all(&mut *tx).await?;
    let cat_edition: Option<String> = sqlx::query_scalar(r#"SELECT "editionId" FROM "AgeCategory" WHERE id=$1"#).bind(&category_id).fetch_optional(&mut *tx).await?;
    if cat_edition.as_deref() != Some(edition_id.as_str()) {
        return Err(invalid_paths(vec!["ageCategoryId".into()]));
    }
    if comps.len() != comp_ids.len() || comps.iter().any(|c| c.1 != category_id) {
        return Ok(key_err(StatusCode::UNPROCESSABLE_ENTITY, "competitionCategory"));
    }

    let current: Vec<String> = parts.iter().filter(|p| !p.2).map(|p| p.1.clone()).collect();
    let diff = diff_competitions(&current, &comp_ids);
    let touched: Vec<String> = diff.added.iter().chain(diff.removed.iter()).cloned().collect();
    let seated = if touched.is_empty() { HashMap::new() } else { seated_map(&mut tx, &touched).await? };
    let locked = locked_changes(&diff, &seated);
    if !locked.is_empty() && !can(user.role, Action::PlanningManage) {
        return Ok(needs_organizer());
    }

    let before = json!({ "school": e.get::<String, _>("school"), "grade": e.get::<String, _>("grade"), "ageCategoryId": e.get::<String, _>("ageCategoryId"),
        "certificateLocale": e.get::<String, _>("certificateLocale"), "notes": e.get::<Option<String>, _>("notes"), "competitionIds": current });
    let mut after = json!({ "school": school, "grade": grade, "ageCategoryId": category_id, "certificateLocale": locale, "notes": notes, "competitionIds": comp_ids });
    if !locked.is_empty() {
        after["afterSeating"] = json!(locked);
    }

    sqlx::query(r#"UPDATE "Entry" SET school=$2, grade=$3, "ageCategoryId"=$4, "certificateLocale"=$5, notes=$6, "updatedAt"=now() WHERE id=$1"#)
        .bind(&entry_id).bind(&school).bind(&grade).bind(&category_id).bind(&locale).bind(&notes)
        .execute(&mut *tx)
        .await?;
    for comp in &diff.removed {
        let p = parts.iter().find(|x| &x.1 == comp).expect("removed participation exists");
        // Keep the row when it already holds seats so history is not lost.
        if p.3 > 0 {
            sqlx::query(r#"UPDATE "Participation" SET withdrawn=true WHERE id=$1"#).bind(&p.0).execute(&mut *tx).await?;
        } else {
            sqlx::query(r#"DELETE FROM "Participation" WHERE id=$1"#).bind(&p.0).execute(&mut *tx).await?;
        }
    }
    for comp in &diff.added {
        match parts.iter().find(|x| &x.1 == comp) {
            Some(p) => {
                sqlx::query(r#"UPDATE "Participation" SET withdrawn=false WHERE id=$1"#).bind(&p.0).execute(&mut *tx).await?;
            }
            None => {
                sqlx::query(r#"INSERT INTO "Participation" (id,"entryId","competitionId") VALUES ($1,$2,$3)"#).bind(new_id()).bind(&entry_id).bind(comp).execute(&mut *tx).await?;
            }
        }
    }
    audit::write(&mut tx, AuditEntry { actor: actor(&user), action: "entry.update", entity_type: "Entry", entity_id: &entry_id, edition_id: Some(&edition_id), before: Some(before), after: Some(after), reason: reason.as_deref(), ip: None }).await?;
    tx.commit().await?;
    Ok(Json(json!({ "ok": true })).into_response())
}

// ───────────────────────── set-entries-status ─────────────────────────

async fn set_entries_status(State(s): State<AppState>, user: AuthUser, Json(body): Json<Value>) -> Result<Response, ApiError> {
    user.require(Action::RegistrationWrite)?;
    let mut errs = Vec::new();
    let mut ids: Vec<String> = Vec::new();
    match body.get("entryIds").and_then(Value::as_array) {
        Some(a) if !a.is_empty() && a.len() <= 500 => {
            for (i, v) in a.iter().enumerate() {
                match v.as_str() {
                    Some(x) if !x.is_empty() => ids.push(x.to_string()),
                    _ => push_once(&mut errs, &format!("entryIds.{i}")),
                }
            }
        }
        _ => push_once(&mut errs, "entryIds"),
    }
    let status = match body.get("status").and_then(Value::as_str) {
        Some(st @ ("REGISTERED" | "WITHDRAWN")) => st.to_string(),
        _ => {
            push_once(&mut errs, "status");
            String::new()
        }
    };
    let reason = match body.get("reason") {
        None => None,
        Some(Value::String(r)) if jslen(r.trim()) <= 500 => Some(r.trim().to_string()),
        _ => {
            push_once(&mut errs, "reason");
            None
        }
    };
    if !errs.is_empty() {
        return Err(invalid_paths(errs));
    }

    let mut tx = s.db.begin().await?;
    // (id, editionId, status); locked in id order so concurrent bulk updates cannot deadlock.
    let entries: Vec<(String, String, String)> =
        sqlx::query_as(r#"SELECT id, "editionId", status::text FROM "Entry" WHERE id = ANY($1) ORDER BY id FOR UPDATE"#).bind(&ids).fetch_all(&mut *tx).await?;
    if entries.is_empty() {
        return Err(ApiError::NotFound);
    }
    let todo: Vec<&(String, String, String)> = entries.iter().filter(|e| e.2 != status).collect();

    if !can(user.role, Action::PlanningManage) {
        let todo_ids: Vec<String> = todo.iter().map(|e| e.0.clone()).collect();
        let comps: Vec<String> = sqlx::query_scalar(r#"SELECT DISTINCT "competitionId" FROM "Participation" WHERE "entryId" = ANY($1) AND NOT withdrawn"#).bind(&todo_ids).fetch_all(&mut *tx).await?;
        if !comps.is_empty() {
            let seated = seated_map(&mut tx, &comps).await?;
            if comps.iter().any(|c| seated.get(c).copied().unwrap_or(false)) {
                return Ok(needs_organizer());
            }
        }
    }

    for (id, edition_id, old) in &todo {
        sqlx::query(r#"UPDATE "Entry" SET status=$2::"EntryStatus", "updatedAt"=now() WHERE id=$1"#).bind(id).bind(&status).execute(&mut *tx).await?;
        let action = if status == "WITHDRAWN" { "entry.withdraw" } else { "entry.restore" };
        audit::write(&mut tx, AuditEntry { actor: actor(&user), action, entity_type: "Entry", entity_id: id, edition_id: Some(edition_id), before: Some(json!({ "status": old })), after: Some(json!({ "status": status })), reason: reason.as_deref(), ip: None }).await?;
    }
    tx.commit().await?;
    Ok(Json(json!({ "ok": true, "count": todo.len() })).into_response())
}

// ───────────────────────── reissue-index-number ─────────────────────────

async fn reissue_index_number(State(s): State<AppState>, user: AuthUser, Json(body): Json<Value>) -> Result<Response, ApiError> {
    user.require(Action::PlanningManage)?;
    let entry_id = body.get("entryId").and_then(Value::as_str).filter(|v| !v.is_empty());
    let reason = body.get("reason").and_then(Value::as_str).map(str::trim).filter(|r| jslen(r) >= 3 && jslen(r) <= 500);
    let (Some(entry_id), Some(reason)) = (entry_id, reason) else {
        return Ok(key_err(StatusCode::UNPROCESSABLE_ENTITY, "reasonRequired"));
    };

    let mut tx = s.db.begin().await?;
    let Some(e) = sqlx::query(
        r#"SELECT e."editionId", e."indexNumber", e."ageCategoryId", a.code, ed.year, ed."indexPattern", ed."sequenceScope"::text AS scope
           FROM "Entry" e JOIN "AgeCategory" a ON a.id=e."ageCategoryId" JOIN "Edition" ed ON ed.id=e."editionId" WHERE e.id=$1 FOR UPDATE OF e"#,
    )
    .bind(entry_id)
    .fetch_optional(&mut *tx)
    .await?
    else {
        return Err(ApiError::NotFound);
    };
    let edition_id: String = e.get("editionId");
    let old: String = e.get("indexNumber");
    // Atomic counter row (row lock via ON CONFLICT DO UPDATE); the unique (editionId, indexNumber) is the safety net.
    let (next, seq) = allocate_index(
        &mut tx,
        &edition_id,
        e.get("year"),
        &e.get::<String, _>("indexPattern"),
        scope_of(&e.get::<String, _>("scope")),
        &e.get::<String, _>("ageCategoryId"),
        &e.get::<String, _>("code"),
    )
    .await?;
    sqlx::query(r#"UPDATE "Entry" SET "indexNumber"=$2, "indexSeq"=$3, "updatedAt"=now() WHERE id=$1"#).bind(entry_id).bind(&next).bind(seq).execute(&mut *tx).await?;
    audit::write(&mut tx, AuditEntry { actor: actor(&user), action: "entry.reissueIndex", entity_type: "Entry", entity_id: entry_id, edition_id: Some(&edition_id), before: Some(json!({ "indexNumber": old })), after: Some(json!({ "indexNumber": next })), reason: Some(reason), ip: None }).await?;
    tx.commit().await?;
    Ok(Json(json!({ "ok": true, "indexNumber": next })).into_response())
}

// ───────────────────────── list / filters / export ─────────────────────────

struct Filters {
    q: String,
    category: String,
    competition: String,
    school: String,
    status: &'static str,
    source: &'static str,
    page: i64,
}

/// JS `parseInt(s, 10) || 1` (leading integer, optional sign).
fn parse_int_prefix(s: &str) -> i64 {
    let t = s.trim_start();
    let (neg, rest) = match t.strip_prefix('-') {
        Some(r) => (true, r),
        None => (false, t.strip_prefix('+').unwrap_or(t)),
    };
    let digits: String = rest.chars().take_while(char::is_ascii_digit).collect();
    let n: i64 = digits.parse().unwrap_or(0);
    if neg { -n } else { n }
}

fn parse_filters(m: &HashMap<String, String>) -> Filters {
    let get = |k: &str| m.get(k).cloned().unwrap_or_default();
    let trunc = |s: String| s.trim().chars().take(100).collect::<String>();
    Filters {
        q: trunc(get("q")),
        category: get("category"),
        competition: get("competition"),
        school: trunc(get("school")),
        status: match get("status").as_str() { "REGISTERED" => "REGISTERED", "WITHDRAWN" => "WITHDRAWN", _ => "" },
        source: match get("source").as_str() { "MANUAL" => "MANUAL", "IMPORT" => "IMPORT", "ONLINE" => "ONLINE", _ => "" },
        page: Some(parse_int_prefix(&get("page"))).filter(|p| *p != 0).unwrap_or(1).max(1),
    }
}

/// buildEntryWhere; the query must alias Entry as `e` and Person as `p`.
fn where_clause(edition_id: &str, f: &Filters) -> (String, Vec<String>) {
    let mut binds = vec![edition_id.to_string()];
    let mut conds = vec![r#"e."editionId" = $1"#.to_string()];
    let add = |binds: &mut Vec<String>, v: &str| {
        binds.push(v.to_string());
        binds.len()
    };
    if !f.category.is_empty() {
        let n = add(&mut binds, &f.category);
        conds.push(format!(r#"e."ageCategoryId" = ${n}"#));
    }
    if !f.status.is_empty() {
        let n = add(&mut binds, f.status);
        conds.push(format!(r#"e.status = ${n}::"EntryStatus""#));
    }
    if !f.source.is_empty() {
        let n = add(&mut binds, f.source);
        conds.push(format!(r#"e.source = ${n}::"EntrySource""#));
    }
    if !f.q.is_empty() {
        let n = add(&mut binds, &f.q);
        let cols = [r#"e."indexNumber""#, r#"p."firstName""#, r#"p."lastName""#, r#"p."personCode""#, r#"p."firstNameTa""#, r#"p."lastNameTa""#];
        conds.push(format!("({})", cols.iter().map(|c| format!("strpos(lower({c}), lower(${n})) > 0")).collect::<Vec<_>>().join(" OR ")));
    }
    if !f.competition.is_empty() {
        let n = add(&mut binds, &f.competition);
        conds.push(format!(r#"EXISTS (SELECT 1 FROM "Participation" x WHERE x."entryId" = e.id AND x."competitionId" = ${n} AND NOT x.withdrawn)"#));
    }
    if !f.school.is_empty() {
        let n = add(&mut binds, &f.school);
        conds.push(format!("strpos(lower(e.school), lower(${n})) > 0"));
    }
    (conds.join(" AND "), binds)
}

const FROM: &str = r#"FROM "Entry" e JOIN "Person" p ON p.id = e."personId" JOIN "AgeCategory" a ON a.id = e."ageCategoryId""#;

/// Non-withdrawn competitions per entry id, ordered by sortOrder.
async fn participations_of(c: &mut PgConnection, ids: &[String]) -> Result<HashMap<String, Vec<Value>>, sqlx::Error> {
    let rows = sqlx::query(
        r#"SELECT pa."entryId", c.id, c.code, c.name, c."nameTa", c."sortOrder" FROM "Participation" pa JOIN "Competition" c ON c.id = pa."competitionId"
           WHERE pa."entryId" = ANY($1) AND NOT pa.withdrawn ORDER BY c."sortOrder", c.code"#,
    )
    .bind(ids)
    .fetch_all(c)
    .await?;
    let mut out: HashMap<String, Vec<Value>> = HashMap::new();
    for r in rows {
        out.entry(r.get("entryId")).or_default().push(json!({ "competition": { "id": r.get::<String, _>("id"), "code": r.get::<String, _>("code"),
            "name": r.get::<String, _>("name"), "nameTa": r.get::<Option<String>, _>("nameTa"), "sortOrder": r.get::<i32, _>("sortOrder") } }));
    }
    Ok(out)
}

async fn list_entries(State(s): State<AppState>, user: AuthUser, Query(m): Query<HashMap<String, String>>) -> Result<Json<Value>, ApiError> {
    user.require(Action::RegistrationWrite)?;
    let edition_id = id_param(&m, "editionId")?;
    let f = parse_filters(&m);
    let page_size = m.get("pageSize").map(|v| parse_int_prefix(v)).filter(|n| *n != 0).unwrap_or(50).clamp(1, 200);
    let (wh, binds) = where_clause(&edition_id, &f);

    let mut qy = sqlx::query_scalar::<_, i64>(sqlx::AssertSqlSafe(format!("SELECT COUNT(*) {FROM} WHERE {wh}")));
    for b in &binds {
        qy = qy.bind(b.clone());
    }
    let total = qy.fetch_one(&s.db).await?;

    let sql = format!(
        r#"SELECT e.id, e."editionId", e."personId", e."ageCategoryId", e."indexNumber", e."indexSeq", e.school, e.grade, e.status::text AS status, e.source::text AS source,
                  e.notes, e."certificateLocale", e."importBatchId", e."createdById",
                  to_char(e."createdAt", {TS_FMT}) AS created, to_char(e."updatedAt", {TS_FMT}) AS updated,
                  p."personCode", p."firstName", p."lastName", p."firstNameTa", p."lastNameTa", a.code AS acode, a.name AS aname, a."nameTa" AS aname_ta
           {FROM} WHERE {wh} ORDER BY a."sortOrder", e."indexSeq", e.id LIMIT {page_size} OFFSET {}"#,
        (f.page - 1) * page_size
    );
    let mut qy = sqlx::query(sqlx::AssertSqlSafe(sql));
    for b in &binds {
        qy = qy.bind(b.clone());
    }
    let rows = qy.fetch_all(&s.db).await?;
    let ids: Vec<String> = rows.iter().map(|r| r.get("id")).collect();
    let mut c = s.db.acquire().await?;
    let mut parts = participations_of(&mut c, &ids).await?;
    let items: Vec<Value> = rows
        .iter()
        .map(|r| {
            let id: String = r.get("id");
            json!({
                "id": id, "editionId": r.get::<String, _>("editionId"), "personId": r.get::<String, _>("personId"), "ageCategoryId": r.get::<String, _>("ageCategoryId"),
                "indexNumber": r.get::<String, _>("indexNumber"), "indexSeq": r.get::<i32, _>("indexSeq"), "school": r.get::<String, _>("school"),
                "grade": r.get::<String, _>("grade"), "status": r.get::<String, _>("status"), "source": r.get::<String, _>("source"),
                "notes": r.get::<Option<String>, _>("notes"), "certificateLocale": r.get::<String, _>("certificateLocale"),
                "importBatchId": r.get::<Option<String>, _>("importBatchId"), "createdById": r.get::<Option<String>, _>("createdById"),
                "createdAt": r.get::<String, _>("created"), "updatedAt": r.get::<String, _>("updated"),
                "person": { "id": r.get::<String, _>("personId"), "personCode": r.get::<String, _>("personCode"), "firstName": r.get::<String, _>("firstName"),
                    "lastName": r.get::<String, _>("lastName"), "firstNameTa": r.get::<Option<String>, _>("firstNameTa"), "lastNameTa": r.get::<Option<String>, _>("lastNameTa") },
                "ageCategory": { "id": r.get::<String, _>("ageCategoryId"), "code": r.get::<String, _>("acode"), "name": r.get::<String, _>("aname"), "nameTa": r.get::<Option<String>, _>("aname_ta") },
                "participations": parts.remove(&id).unwrap_or_default(),
            })
        })
        .collect();
    Ok(Json(json!({ "items": items, "total": total })))
}

async fn entry_filter_options(State(s): State<AppState>, user: AuthUser, Query(m): Query<HashMap<String, String>>) -> Result<Json<Value>, ApiError> {
    user.require(Action::RegistrationWrite)?;
    let edition_id = id_param(&m, "editionId")?;
    let cats = sqlx::query(r#"SELECT id, code, name, "nameTa" FROM "AgeCategory" WHERE "editionId"=$1 ORDER BY "sortOrder", code"#).bind(&edition_id).fetch_all(&s.db).await?;
    let comps = sqlx::query(
        r#"SELECT c.id, c."ageCategoryId", c.code, c.name, c."nameTa" FROM "Competition" c JOIN "AgeCategory" a ON a.id=c."ageCategoryId" WHERE a."editionId"=$1 ORDER BY c."sortOrder", c.code"#,
    )
    .bind(&edition_id)
    .fetch_all(&s.db)
    .await?;
    let schools: Vec<String> = sqlx::query_scalar(r#"SELECT DISTINCT school FROM "Entry" WHERE "editionId"=$1 ORDER BY school LIMIT 500"#).bind(&edition_id).fetch_all(&s.db).await?;
    let categories: Vec<Value> = cats
        .iter()
        .map(|cat| {
            let cid: String = cat.get("id");
            let cl: Vec<Value> = comps
                .iter()
                .filter(|x| x.get::<String, _>("ageCategoryId") == cid)
                .map(|x| json!({ "id": x.get::<String, _>("id"), "code": x.get::<String, _>("code"), "name": x.get::<String, _>("name"), "nameTa": x.get::<Option<String>, _>("nameTa") }))
                .collect();
            json!({ "id": cid, "code": cat.get::<String, _>("code"), "name": cat.get::<String, _>("name"), "nameTa": cat.get::<Option<String>, _>("nameTa"), "competitions": cl })
        })
        .collect();
    Ok(Json(json!({ "categories": categories, "schools": schools.into_iter().filter(|x| !x.is_empty()).collect::<Vec<_>>() })))
}

/// Index-number slips for `?ids=a,b`, in that order; only entries of the first one's edition.
async fn slips(State(s): State<AppState>, user: AuthUser, Query(m): Query<HashMap<String, String>>) -> Result<Json<Value>, ApiError> {
    user.require(Action::RegistrationWrite)?;
    let mut ids: Vec<String> = Vec::new();
    for id in id_param(&m, "ids")?.split(',').filter(|x| !x.is_empty()) {
        if ids.len() < 200 && !ids.iter().any(|x| x == id) {
            ids.push(id.to_string());
        }
    }
    let rows = sqlx::query(
        r#"SELECT e.id, e."indexNumber", e.school, e.grade, p."personCode", p."firstName", p."lastName", p."firstNameTa", p."lastNameTa",
                  ed.name AS ed_name, ed."nameTa" AS ed_name_ta, a.name AS aname, a."nameTa" AS aname_ta
           FROM "Entry" e JOIN "Person" p ON p.id = e."personId" JOIN "Edition" ed ON ed.id = e."editionId" JOIN "AgeCategory" a ON a.id = e."ageCategoryId"
           WHERE e.id = ANY($1) AND e."editionId" = (SELECT "editionId" FROM "Entry" WHERE id = $2)"#,
    )
    .bind(&ids)
    .bind(ids.first())
    .fetch_all(&s.db)
    .await?;
    let mut parts = participations_of(&mut *s.db.acquire().await?, &ids).await?;
    let items: Vec<Value> = ids
        .iter()
        .filter_map(|id| rows.iter().find(|r| r.get::<String, _>("id") == *id))
        .map(|r| {
            let id: String = r.get("id");
            json!({
                "id": id, "indexNumber": r.get::<String, _>("indexNumber"), "school": r.get::<String, _>("school"), "grade": r.get::<String, _>("grade"),
                "person": { "personCode": r.get::<String, _>("personCode"), "firstName": r.get::<String, _>("firstName"), "lastName": r.get::<String, _>("lastName"),
                    "firstNameTa": r.get::<Option<String>, _>("firstNameTa"), "lastNameTa": r.get::<Option<String>, _>("lastNameTa") },
                "edition": { "name": r.get::<String, _>("ed_name"), "nameTa": r.get::<Option<String>, _>("ed_name_ta") },
                "category": { "name": r.get::<String, _>("aname"), "nameTa": r.get::<Option<String>, _>("aname_ta") },
                "participations": parts.remove(&id).unwrap_or_default(),
            })
        })
        .collect();
    Ok(Json(json!({ "items": items })))
}

const HEADERS: [&str; 13] = ["Index number", "Person code", "First name", "Last name", "First name (Tamil)", "Last name (Tamil)", "Category", "School", "Grade", "Competitions", "Status", "Source", "Phone"];

fn csv_cell(v: &str) -> String {
    if v.contains(['"', ',', '\n', '\r']) { format!("\"{}\"", v.replace('"', "\"\"")) } else { v.to_string() }
}

/// Staff only. DOB is deliberately not exported. CSV only (the TS also offers .xlsx; no xlsx crate here).
async fn export_entries(State(s): State<AppState>, user: AuthUser, jar: CookieJar, Query(m): Query<HashMap<String, String>>) -> Result<Response, ApiError> {
    if user.require(Action::RegistrationWrite).is_err() {
        return Ok((StatusCode::FORBIDDEN, "Forbidden").into_response());
    }
    let mut c = s.db.acquire().await?;
    let Some((edition_id, year)) = current_edition(&mut c, &jar).await? else { return Ok((StatusCode::NOT_FOUND, "No edition").into_response()) };
    let f = parse_filters(&m);
    let (wh, binds) = where_clause(&edition_id, &f);
    let sql = format!(
        r#"SELECT e.id, e."indexNumber", p."personCode", p."firstName", p."lastName", p."firstNameTa", p."lastNameTa", a.code AS acode, e.school, e.grade,
                  e.status::text AS status, e.source::text AS source, p.phone
           {FROM} WHERE {wh} ORDER BY a."sortOrder", e."indexSeq", e.id"#
    );
    let mut qy = sqlx::query(sqlx::AssertSqlSafe(sql));
    for b in &binds {
        qy = qy.bind(b.clone());
    }
    let rows = qy.fetch_all(&mut *c).await?;
    let ids: Vec<String> = rows.iter().map(|r| r.get("id")).collect();
    let parts = participations_of(&mut c, &ids).await?;

    let table: Vec<[String; 13]> = rows
        .iter()
        .map(|r| {
            let id: String = r.get("id");
            let comps = parts.get(&id).map(|v| v.iter().map(|p| p["competition"]["name"].as_str().unwrap_or("").to_string()).collect::<Vec<_>>().join("; ")).unwrap_or_default();
            let opt = |k: &str| r.get::<Option<String>, _>(k).unwrap_or_default();
            [
                r.get::<String, _>("indexNumber"), r.get::<String, _>("personCode"), r.get::<String, _>("firstName"), r.get::<String, _>("lastName"),
                opt("firstNameTa"), opt("lastNameTa"), r.get::<String, _>("acode"), r.get::<String, _>("school"), r.get::<String, _>("grade"),
                comps, r.get::<String, _>("status"), r.get::<String, _>("source"), opt("phone"),
            ]
        })
        .collect();

    // Anything but format=csv is Excel, as in the Next.js route.
    let (content_type, ext, body) = if m.get("format").map(String::as_str) == Some("csv") {
        // BOM so Excel reads Tamil text as UTF-8.
        let line = |cells: &[&str]| cells.iter().map(|c| csv_cell(c)).collect::<Vec<_>>().join(",");
        let mut out = String::from("\u{feff}");
        out.push_str(&line(&HEADERS));
        for row in &table {
            out.push_str("\r\n");
            out.push_str(&line(&row.each_ref().map(String::as_str)));
        }
        ("text/csv; charset=utf-8", "csv", out.into_bytes())
    } else {
        let bytes = match entries_workbook(&table) {
            Ok(b) => b,
            Err(e) => {
                tracing::error!(error = %e, "entries export failed");
                return Ok(key_err(StatusCode::INTERNAL_SERVER_ERROR, "internal"));
            }
        };
        ("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "xlsx", bytes)
    };
    Ok((
        [
            (header::CONTENT_TYPE, content_type.to_string()),
            (header::CONTENT_DISPOSITION, format!("attachment; filename=\"entries-{year}.{ext}\"")),
        ],
        body,
    )
        .into_response())
}

fn entries_workbook(table: &[[String; 13]]) -> Result<Vec<u8>, XlsxError> {
    let mut wb = Workbook::new();
    let ws = wb.add_worksheet();
    ws.set_name("Entries")?;
    ws.write_row_with_format(0, 0, HEADERS, &Format::new().set_bold())?;
    for (i, row) in table.iter().enumerate() {
        ws.write_row(i as u32 + 1, 0, row)?;
    }
    ws.set_freeze_panes(1, 0)?;
    for col in 0..HEADERS.len() as u16 {
        ws.set_column_width(col, 18)?;
    }
    wb.save_to_buffer()
}
