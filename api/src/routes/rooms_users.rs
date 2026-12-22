//! Rooms (src/server/actions/rooms.ts), staff users (actions/users.ts, queries/users.ts) and the audit log (queries/audit.ts).
use std::collections::HashMap;

use axum::{
    Json, Router,
    extract::{Path, Query, State},
    http::StatusCode,
    response::{IntoResponse, Response},
    routing::{get, post},
};
use chrono::{NaiveDate, NaiveDateTime};
use serde_json::{Value, json};
use sqlx::{PgConnection, Row};

use super::{AppState, guard::csrf_guarded};
use crate::{
    audit::{self, Actor, AuditEntry},
    auth::{permissions::Action, session::AuthUser},
    error::ApiError,
    http::{new_id, ok, ok_id},
};

pub fn routes() -> Router<AppState> {
    csrf_guarded(
        Router::new()
            .route("/api/rooms/{edition_id}/create-room", post(create_room))
            .route("/api/rooms/{id}/update-room", post(update_room))
            .route("/api/rooms/{id}/delete-room", post(delete_room))
            .route("/api/users/create-user", post(create_user))
            .route("/api/users/update-user", post(update_user))
            .route("/api/users/set-user-active", post(set_user_active))
            .route("/api/users/reset-user-password", post(reset_user_password))
            .route("/api/users/list-users", get(list_users))
            .route("/api/audit/list-audit", get(list_audit))
            .route("/api/audit/audit-editions", get(audit_editions)),
    )
}

// ───────────────────────── shared helpers ─────────────────────────

fn actor(u: &AuthUser) -> Actor {
    Actor { kind: "user", id: Some(u.id.clone()), name: Some(u.name.clone()) }
}

/// JS string length (UTF-16 code units), as zod `.min/.max` counts it.
fn jslen(s: &str) -> usize {
    s.encode_utf16().count()
}

fn iso(t: NaiveDateTime) -> String {
    t.format("%Y-%m-%dT%H:%M:%S%.3fZ").to_string()
}

fn invalid(keys: &[&str]) -> ApiError {
    ApiError::Invalid(keys.iter().map(|k| (k.to_string(), "invalid".to_string())).collect())
}

/// 422 with a bare error key, e.g. `{ ok:false, error:"password" }`.
fn key422(key: &str) -> Response {
    (StatusCode::UNPROCESSABLE_ENTITY, Json(json!({ "ok": false, "error": key }))).into_response()
}

fn str_field(v: &Value, k: &str) -> Option<String> {
    v.get(k).and_then(Value::as_str).map(str::to_string)
}

// ───────────────────────── rooms ─────────────────────────

struct RoomInput {
    name: String,
    building: Option<String>,
    capacity: i32,
    notes: Option<String>,
}

/// zod `optText(max)`: trims strings, empty/null/missing -> None, other types are invalid.
fn opt_text(v: &Value, key: &str, max: usize) -> Result<Option<String>, ()> {
    match v.get(key) {
        None | Some(Value::Null) => Ok(None),
        Some(Value::String(s)) => {
            let t = s.trim();
            if t.is_empty() {
                Ok(None)
            } else if jslen(t) > max {
                Err(())
            } else {
                Ok(Some(t.to_string()))
            }
        }
        _ => Err(()),
    }
}

/// z.coerce.number().int().min(1).max(10000)
fn coerce_capacity(v: Option<&Value>) -> Option<i32> {
    let n = match v? {
        Value::Number(n) => n.as_f64()?,
        Value::String(s) => s.trim().parse::<f64>().ok()?,
        Value::Bool(b) => f64::from(u8::from(*b)),
        _ => return None,
    };
    if n.is_finite() && n.fract() == 0.0 && (1.0..=10000.0).contains(&n) { Some(n as i32) } else { None }
}

fn parse_room(v: &Value) -> Result<RoomInput, ApiError> {
    let mut bad: Vec<&str> = Vec::new();
    let name = v.get("name").and_then(Value::as_str).map(|s| s.trim().to_string()).filter(|s| !s.is_empty() && jslen(s) <= 80);
    if name.is_none() {
        bad.push("name");
    }
    let building = opt_text(v, "building", 80);
    if building.is_err() {
        bad.push("building");
    }
    let capacity = coerce_capacity(v.get("capacity"));
    if capacity.is_none() {
        bad.push("capacity");
    }
    let notes = opt_text(v, "notes", 300);
    if notes.is_err() {
        bad.push("notes");
    }
    if !bad.is_empty() {
        return Err(invalid(&bad));
    }
    Ok(RoomInput { name: name.unwrap(), building: building.unwrap(), capacity: capacity.unwrap(), notes: notes.unwrap() })
}

fn room_json(id: &str, edition_id: &str, name: &str, building: &Option<String>, capacity: i32, notes: &Option<String>) -> Value {
    json!({ "id": id, "editionId": edition_id, "name": name, "building": building, "capacity": capacity, "notes": notes })
}

async fn create_room(
    State(st): State<AppState>,
    user: AuthUser,
    Path(edition_id): Path<String>,
    Json(body): Json<Value>,
) -> Result<Json<Value>, ApiError> {
    user.require(Action::SetupManage)?;
    let r = parse_room(&body)?;
    let mut tx = st.db.begin().await?;
    let exists: Option<String> = sqlx::query_scalar(r#"SELECT id FROM "Edition" WHERE id = $1"#).bind(&edition_id).fetch_optional(&mut *tx).await?;
    if exists.is_none() {
        return Err(ApiError::NotFound);
    }
    let id = new_id();
    sqlx::query(r#"INSERT INTO "Room" (id, "editionId", name, building, capacity, notes) VALUES ($1,$2,$3,$4,$5,$6)"#)
        .bind(&id)
        .bind(&edition_id)
        .bind(&r.name)
        .bind(&r.building)
        .bind(r.capacity)
        .bind(&r.notes)
        .execute(&mut *tx)
        .await?;
    audit::write(
        &mut tx,
        AuditEntry {
            actor: actor(&user),
            action: "room.create",
            entity_type: "Room",
            entity_id: &id,
            edition_id: Some(&edition_id),
            before: None,
            after: Some(room_json(&id, &edition_id, &r.name, &r.building, r.capacity, &r.notes)),
            reason: None,
            ip: None,
        },
    )
    .await?;
    tx.commit().await?;
    Ok(ok_id(&id))
}

async fn update_room(State(st): State<AppState>, user: AuthUser, Path(id): Path<String>, Json(body): Json<Value>) -> Result<Json<Value>, ApiError> {
    user.require(Action::SetupManage)?;
    let r = parse_room(&body)?;
    let mut tx = st.db.begin().await?;
    let row = sqlx::query(r#"SELECT "editionId", name, building, capacity, notes FROM "Room" WHERE id = $1 FOR UPDATE"#)
        .bind(&id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or(ApiError::NotFound)?;
    let edition_id: String = row.get("editionId");
    let before = room_json(&id, &edition_id, &row.get::<String, _>("name"), &row.get("building"), row.get("capacity"), &row.get("notes"));
    sqlx::query(r#"UPDATE "Room" SET name=$2, building=$3, capacity=$4, notes=$5 WHERE id=$1"#)
        .bind(&id)
        .bind(&r.name)
        .bind(&r.building)
        .bind(r.capacity)
        .bind(&r.notes)
        .execute(&mut *tx)
        .await?;
    audit::write(
        &mut tx,
        AuditEntry {
            actor: actor(&user),
            action: "room.update",
            entity_type: "Room",
            entity_id: &id,
            edition_id: Some(&edition_id),
            before: Some(before),
            after: Some(room_json(&id, &edition_id, &r.name, &r.building, r.capacity, &r.notes)),
            reason: None,
            ip: None,
        },
    )
    .await?;
    tx.commit().await?;
    Ok(ok())
}

async fn delete_room(State(st): State<AppState>, user: AuthUser, Path(id): Path<String>) -> Result<Json<Value>, ApiError> {
    user.require(Action::SetupManage)?;
    let mut tx = st.db.begin().await?;
    let row = sqlx::query(r#"SELECT "editionId", name, capacity FROM "Room" WHERE id = $1 FOR UPDATE"#)
        .bind(&id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or(ApiError::NotFound)?;
    let rounds: i64 = sqlx::query_scalar(r#"SELECT count(*) FROM "Round" WHERE "roomId" = $1"#).bind(&id).fetch_one(&mut *tx).await?;
    if rounds > 0 {
        return Err(ApiError::Conflict("inUse"));
    }
    let edition_id: String = row.get("editionId");
    let name: String = row.get("name");
    let capacity: i32 = row.get("capacity");
    sqlx::query(r#"DELETE FROM "Room" WHERE id = $1"#).bind(&id).execute(&mut *tx).await?;
    audit::write(
        &mut tx,
        AuditEntry {
            actor: actor(&user),
            action: "room.delete",
            entity_type: "Room",
            entity_id: &id,
            edition_id: Some(&edition_id),
            before: Some(json!({ "name": name, "capacity": capacity })),
            after: None,
            reason: None,
            ip: None,
        },
    )
    .await?;
    tx.commit().await?;
    Ok(ok())
}

// ───────────────────────── users ─────────────────────────

const ROLES: [&str; 3] = ["ADMIN", "ORGANIZER", "DATA_ENTRY"];
const LOCALES: [&str; 2] = ["en", "ta"];

fn valid_password(p: Option<&Value>) -> Option<String> {
    let s = p?.as_str()?;
    let n = jslen(s);
    if (10..=200).contains(&n) { Some(s.to_string()) } else { None }
}

/// Close to zod's `.email()`: one `@`, no whitespace, dotted domain without empty labels.
pub(super) fn valid_email(e: &str) -> bool {
    if e.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return false;
    }
    let Some((local, domain)) = e.split_once('@') else { return false };
    if local.is_empty() || local.len() > 64 || domain.contains('@') || !domain.contains('.') {
        return false;
    }
    if local.starts_with('.') || local.ends_with('.') || local.contains("..") {
        return false;
    }
    domain.split('.').all(|l| !l.is_empty() && !l.starts_with('-') && !l.ends_with('-') && l.chars().all(|c| c.is_alphanumeric() || c == '-'))
}

fn valid_name(v: &Value) -> Option<String> {
    v.get("name").and_then(Value::as_str).map(|s| s.trim().to_string()).filter(|s| !s.is_empty() && jslen(s) <= 120)
}

fn one_of(v: &Value, key: &str, allowed: &[&str]) -> Option<String> {
    str_field(v, key).filter(|s| allowed.contains(&s.as_str()))
}

/// Run bcrypt (cost 10) off the async workers.
async fn hash_password(p: String) -> Result<String, ApiError> {
    tokio::task::spawn_blocking(move || bcrypt::hash(p, 10))
        .await
        .map_err(|_| ApiError::Db(sqlx::Error::Protocol("bcrypt join".into())))?
        .map_err(|_| ApiError::Db(sqlx::Error::Protocol("bcrypt".into())))
}

struct UserSnap {
    id: String,
    name: String,
    email: String,
    role: String,
    locale: String,
    active: bool,
}

impl UserSnap {
    /// `safe()` of users.ts: never includes the password hash.
    fn json(&self) -> Value {
        json!({ "id": self.id, "name": self.name, "email": self.email, "role": self.role, "locale": self.locale, "active": self.active })
    }
}

fn snap(r: &sqlx::postgres::PgRow) -> UserSnap {
    UserSnap { id: r.get("id"), name: r.get("name"), email: r.get("email"), role: r.get("role"), locale: r.get("locale"), active: r.get("active") }
}

/// Another active admin must remain after `user_id` loses admin rights or is deactivated.
/// Active admin rows are locked so concurrent demotions cannot both succeed.
async fn other_active_admins(conn: &mut PgConnection, user_id: &str) -> Result<usize, sqlx::Error> {
    let rows = sqlx::query(r#"SELECT id FROM "User" WHERE role = 'ADMIN' AND active = true FOR UPDATE"#).fetch_all(conn).await?;
    Ok(rows.iter().filter(|r| r.get::<String, _>("id") != user_id).count())
}

async fn create_user(State(st): State<AppState>, user: AuthUser, Json(body): Json<Value>) -> Result<Response, ApiError> {
    user.require(Action::UsersManage)?;
    let name = valid_name(&body);
    let email = str_field(&body, "email").map(|s| s.trim().to_lowercase()).filter(|e| jslen(e) <= 200 && valid_email(e));
    let role = one_of(&body, "role", &ROLES);
    let locale = one_of(&body, "locale", &LOCALES);
    let password = valid_password(body.get("password"));
    // TS: any problem with the password -> "password", otherwise any other problem -> "invalid"
    if password.is_none() {
        return Ok(key422("password"));
    }
    let (Some(name), Some(email), Some(role), Some(locale), Some(password)) = (name, email, role, locale, password) else {
        return Ok(key422("invalid"));
    };
    let mut tx = st.db.begin().await?;
    let taken: Option<String> = sqlx::query_scalar(r#"SELECT id FROM "User" WHERE email = $1"#).bind(&email).fetch_optional(&mut *tx).await?;
    if taken.is_some() {
        return Err(ApiError::Conflict("emailTaken"));
    }
    let hash = hash_password(password).await?;
    let id = new_id();
    sqlx::query(
        r#"INSERT INTO "User" (id, name, email, "passwordHash", role, locale, active, "createdAt", "updatedAt")
           VALUES ($1,$2,$3,$4,$5::"Role",$6,true,now(),now())"#,
    )
    .bind(&id)
    .bind(&name)
    .bind(&email)
    .bind(&hash)
    .bind(&role)
    .bind(&locale)
    .execute(&mut *tx)
    .await?;
    let after = UserSnap { id: id.clone(), name, email, role, locale, active: true };
    audit::write(
        &mut tx,
        AuditEntry {
            actor: actor(&user),
            action: "user.create",
            entity_type: "User",
            entity_id: &id,
            edition_id: None,
            before: None,
            after: Some(after.json()),
            reason: None,
            ip: None,
        },
    )
    .await?;
    tx.commit().await?;
    Ok(ok().into_response())
}

async fn update_user(State(st): State<AppState>, user: AuthUser, Json(body): Json<Value>) -> Result<Json<Value>, ApiError> {
    user.require(Action::UsersManage)?;
    let id = str_field(&body, "id").filter(|s| !s.is_empty());
    let (Some(id), Some(name), Some(role), Some(locale)) = (id, valid_name(&body), one_of(&body, "role", &ROLES), one_of(&body, "locale", &LOCALES)) else {
        return Err(invalid(&["_"]));
    };
    let mut tx = st.db.begin().await?;
    let row = sqlx::query(r#"SELECT id, name, email, role::text AS role, locale, active FROM "User" WHERE id = $1 FOR UPDATE"#)
        .bind(&id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or(ApiError::NotFound)?;
    let before = snap(&row);
    if before.role == "ADMIN" && role != "ADMIN" && before.active && other_active_admins(&mut tx, &id).await? == 0 {
        return Err(ApiError::Conflict("lastAdmin"));
    }
    sqlx::query(r#"UPDATE "User" SET name=$2, role=$3::"Role", locale=$4, "updatedAt"=now() WHERE id=$1"#)
        .bind(&id)
        .bind(&name)
        .bind(&role)
        .bind(&locale)
        .execute(&mut *tx)
        .await?;
    let after = UserSnap { id: id.clone(), name, email: before.email.clone(), role, locale, active: before.active };
    audit::write(
        &mut tx,
        AuditEntry {
            actor: actor(&user),
            action: if before.role != after.role { "user.role_change" } else { "user.update" },
            entity_type: "User",
            entity_id: &id,
            edition_id: None,
            before: Some(before.json()),
            after: Some(after.json()),
            reason: None,
            ip: None,
        },
    )
    .await?;
    tx.commit().await?;
    Ok(ok())
}

async fn set_user_active(State(st): State<AppState>, user: AuthUser, Json(body): Json<Value>) -> Result<Json<Value>, ApiError> {
    user.require(Action::UsersManage)?;
    let id = str_field(&body, "id").filter(|s| !s.is_empty());
    let active = body.get("active").and_then(Value::as_bool);
    let (Some(id), Some(active)) = (id, active) else { return Err(invalid(&["_"])) };
    if !active && id == user.id {
        return Err(ApiError::Conflict("self"));
    }
    let mut tx = st.db.begin().await?;
    let row = sqlx::query(r#"SELECT id, name, email, role::text AS role, locale, active FROM "User" WHERE id = $1 FOR UPDATE"#)
        .bind(&id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or(ApiError::NotFound)?;
    let before = snap(&row);
    if !active && before.role == "ADMIN" && before.active && other_active_admins(&mut tx, &id).await? == 0 {
        return Err(ApiError::Conflict("lastAdmin"));
    }
    sqlx::query(r#"UPDATE "User" SET active=$2, "updatedAt"=now() WHERE id=$1"#).bind(&id).bind(active).execute(&mut *tx).await?;
    let after = UserSnap { active, id: before.id.clone(), name: before.name.clone(), email: before.email.clone(), role: before.role.clone(), locale: before.locale.clone() };
    audit::write(
        &mut tx,
        AuditEntry {
            actor: actor(&user),
            action: if active { "user.reactivate" } else { "user.deactivate" },
            entity_type: "User",
            entity_id: &id,
            edition_id: None,
            before: Some(before.json()),
            after: Some(after.json()),
            reason: None,
            ip: None,
        },
    )
    .await?;
    tx.commit().await?;
    Ok(ok())
}

async fn reset_user_password(State(st): State<AppState>, user: AuthUser, Json(body): Json<Value>) -> Result<Response, ApiError> {
    user.require(Action::UsersManage)?;
    let id = str_field(&body, "id").filter(|s| !s.is_empty());
    let (Some(id), Some(password)) = (id, valid_password(body.get("password"))) else { return Ok(key422("password")) };
    let hash = hash_password(password).await?;
    let mut tx = st.db.begin().await?;
    let email: String = sqlx::query_scalar(r#"SELECT email FROM "User" WHERE id = $1 FOR UPDATE"#)
        .bind(&id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or(ApiError::NotFound)?;
    sqlx::query(r#"UPDATE "User" SET "passwordHash"=$2, "updatedAt"=now() WHERE id=$1"#).bind(&id).bind(&hash).execute(&mut *tx).await?;
    // never log the hash or password
    audit::write(
        &mut tx,
        AuditEntry {
            actor: actor(&user),
            action: "user.password_reset",
            entity_type: "User",
            entity_id: &id,
            edition_id: None,
            before: None,
            after: Some(json!({ "email": email })),
            reason: None,
            ip: None,
        },
    )
    .await?;
    tx.commit().await?;
    Ok(ok().into_response())
}

async fn list_users(State(st): State<AppState>, user: AuthUser) -> Result<Json<Value>, ApiError> {
    user.require(Action::UsersManage)?;
    let rows = sqlx::query(
        r#"SELECT id, name, email, role::text AS role, locale, active, "lastLoginAt", "createdAt"
           FROM "User" ORDER BY active DESC, name ASC"#,
    )
    .fetch_all(&st.db)
    .await?;
    let items: Vec<Value> = rows
        .iter()
        .map(|r| {
            json!({
                "id": r.get::<String, _>("id"), "name": r.get::<String, _>("name"), "email": r.get::<String, _>("email"),
                "role": r.get::<String, _>("role"), "locale": r.get::<String, _>("locale"), "active": r.get::<bool, _>("active"),
                "lastLoginAt": r.get::<Option<NaiveDateTime>, _>("lastLoginAt").map(iso),
                "createdAt": iso(r.get::<NaiveDateTime, _>("createdAt")),
            })
        })
        .collect();
    Ok(Json(json!({ "items": items })))
}

// ───────────────────────── audit ─────────────────────────

#[derive(Debug, PartialEq)]
enum Bind {
    Text(String),
    Ts(NaiveDateTime),
}

/// `YYYY-MM-DD` only; start or inclusive end of that UTC day (naive: the column is `timestamp(3)` in UTC).
fn parse_day(s: Option<&str>, end_of_day: bool) -> Option<NaiveDateTime> {
    let s = s?;
    let b = s.as_bytes();
    let shaped = b.len() == 10 && b.iter().enumerate().all(|(i, c)| if i == 4 || i == 7 { *c == b'-' } else { c.is_ascii_digit() });
    if !shaped {
        return None;
    }
    let d = NaiveDate::parse_from_str(s, "%Y-%m-%d").ok()?;
    if end_of_day { d.and_hms_milli_opt(23, 59, 59, 999) } else { d.and_hms_milli_opt(0, 0, 0, 0) }
}

/// Mirror of `buildAuditWhere`: the SQL contains only `$n` placeholders and constants; user input is only ever bound.
/// "contains, case-insensitive" uses `position(lower($n) in lower(col)) > 0`, which needs no LIKE escaping.
fn build_audit_where(q: &HashMap<String, String>) -> (String, Vec<Bind>) {
    let mut conds: Vec<String> = Vec::new();
    let mut binds: Vec<Bind> = Vec::new();
    let text = |binds: &mut Vec<Bind>, v: &str| {
        binds.push(Bind::Text(v.to_string()));
        binds.len()
    };
    let get = |k: &str| q.get(k).map(|s| s.trim()).filter(|s| !s.is_empty());
    if let Some(a) = get("actor") {
        let n = text(&mut binds, a);
        conds.push(format!(r#"(position(lower(${n}) in lower("actorName")) > 0 OR "actorId" = ${n})"#));
    }
    if let Some(a) = get("action") {
        let n = text(&mut binds, a);
        conds.push(format!("position(lower(${n}) in lower(action)) > 0"));
    }
    if let Some(e) = get("entity") {
        let n = text(&mut binds, e);
        conds.push(format!(r#"(position(lower(${n}) in lower("entityType")) > 0 OR "entityId" = ${n})"#));
    }
    if let Some(f) = parse_day(q.get("from").map(String::as_str), false) {
        binds.push(Bind::Ts(f));
        conds.push(format!("at >= ${}", binds.len()));
    }
    if let Some(t) = parse_day(q.get("to").map(String::as_str), true) {
        binds.push(Bind::Ts(t));
        conds.push(format!("at <= ${}", binds.len()));
    }
    if let Some(e) = q.get("edition").filter(|s| !s.is_empty()) {
        let n = text(&mut binds, e);
        conds.push(format!(r#""editionId" = ${n}"#));
    }
    let sql = if conds.is_empty() { String::new() } else { format!(" WHERE {}", conds.join(" AND ")) };
    (sql, binds)
}

fn bind_all<'q>(
    mut query: sqlx::query::Query<'q, sqlx::Postgres, sqlx::postgres::PgArguments>,
    binds: &'q [Bind],
) -> sqlx::query::Query<'q, sqlx::Postgres, sqlx::postgres::PgArguments> {
    for b in binds {
        query = match b {
            Bind::Text(s) => query.bind(s.as_str()),
            Bind::Ts(t) => query.bind(*t),
        };
    }
    query
}

async fn list_audit(State(st): State<AppState>, user: AuthUser, Query(q): Query<HashMap<String, String>>) -> Result<Json<Value>, ApiError> {
    // The audit page of the source app is gated by audit.read.
    user.require(Action::AuditRead)?;
    let (where_sql, binds) = build_audit_where(&q);
    let page: i64 = q.get("page").and_then(|s| s.trim().parse::<f64>().ok()).map(|f| f.floor() as i64).filter(|p| *p >= 1).unwrap_or(1);
    let page_size: i64 = q.get("pageSize").and_then(|s| s.trim().parse::<i64>().ok()).unwrap_or(50).clamp(1, 200);

    let total: i64 = bind_all(sqlx::query(sqlx::AssertSqlSafe(format!(r#"SELECT count(*) AS n FROM "AuditLog"{where_sql}"#))), &binds)
        .fetch_one(&st.db)
        .await?
        .get("n");
    let n = binds.len();
    let sql = format!(
        r#"SELECT id, at, "actorType", "actorId", "actorName", action, "entityType", "entityId", "editionId", before, after, reason, ip
           FROM "AuditLog"{where_sql} ORDER BY at DESC, id DESC LIMIT ${} OFFSET ${}"#,
        n + 1,
        n + 2
    );
    let rows = bind_all(sqlx::query(sqlx::AssertSqlSafe(sql)), &binds).bind(page_size).bind((page - 1) * page_size).fetch_all(&st.db).await?;
    let items: Vec<Value> = rows
        .iter()
        .map(|r| {
            json!({
                "id": r.get::<String, _>("id"), "at": iso(r.get::<NaiveDateTime, _>("at")),
                "actorType": r.get::<String, _>("actorType"), "actorId": r.get::<Option<String>, _>("actorId"),
                "actorName": r.get::<Option<String>, _>("actorName"), "action": r.get::<String, _>("action"),
                "entityType": r.get::<String, _>("entityType"), "entityId": r.get::<String, _>("entityId"),
                "editionId": r.get::<Option<String>, _>("editionId"),
                "before": r.get::<Option<Value>, _>("before"), "after": r.get::<Option<Value>, _>("after"),
                "reason": r.get::<Option<String>, _>("reason"), "ip": r.get::<Option<String>, _>("ip"),
            })
        })
        .collect();
    let pages = ((total + page_size - 1) / page_size).max(1);
    Ok(Json(json!({ "items": items, "total": total, "page": page, "pageSize": page_size, "pages": pages })))
}

async fn audit_editions(State(st): State<AppState>, user: AuthUser) -> Result<Json<Value>, ApiError> {
    user.require(Action::AuditRead)?;
    let rows = sqlx::query(r#"SELECT id, year, name FROM "Edition" ORDER BY year DESC"#).fetch_all(&st.db).await?;
    let items: Vec<Value> = rows
        .iter()
        .map(|r| json!({ "id": r.get::<String, _>("id"), "year": r.get::<i32, _>("year"), "name": r.get::<String, _>("name") }))
        .collect();
    Ok(Json(json!({ "items": items })))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn q(pairs: &[(&str, &str)]) -> HashMap<String, String> {
        pairs.iter().map(|(a, b)| (a.to_string(), b.to_string())).collect()
    }

    #[test]
    fn room_validation() {
        let ok = parse_room(&json!({ "name": "  Hall ", "building": "  ", "capacity": "40", "notes": null })).unwrap();
        assert_eq!((ok.name.as_str(), ok.building, ok.capacity, ok.notes), ("Hall", None, 40, None));
        for bad in [json!({}), json!({ "name": "", "capacity": 5 }), json!({ "name": "a", "capacity": 0 }), json!({ "name": "a", "capacity": 1.5 }), json!({ "name": "a", "capacity": 10001 })] {
            assert!(matches!(parse_room(&bad), Err(ApiError::Invalid(_))));
        }
        let Err(ApiError::Invalid(m)) = parse_room(&json!({ "name": "a", "capacity": 2, "notes": 5 })) else { panic!() };
        assert_eq!(m.get("notes").map(String::as_str), Some("invalid"));
    }

    #[test]
    fn password_and_email_rules() {
        assert!(valid_password(Some(&json!("0123456789"))).is_some());
        assert!(valid_password(Some(&json!("012345678"))).is_none());
        assert!(valid_password(Some(&json!("x".repeat(201)))).is_none());
        assert!(valid_password(None).is_none());
        assert!(valid_email("a.b@example.com"));
        for e in ["a@b", "a b@c.com", "@c.com", "a@@c.com", "a@c..com", "plain"] {
            assert!(!valid_email(e), "{e}");
        }
    }

    #[test]
    fn audit_where_uses_only_placeholders() {
        let evil = "x'; DROP TABLE \"AuditLog\"; --";
        let (sql, binds) = build_audit_where(&q(&[("actor", evil), ("action", " login "), ("entity", "User"), ("from", "2026-01-02"), ("to", "2026-01-03"), ("edition", "e1")]));
        assert!(!sql.contains("DROP") && !sql.contains(evil));
        assert_eq!(binds.len(), 6);
        assert_eq!(binds[0], Bind::Text(evil.into()));
        assert_eq!(binds[1], Bind::Text("login".into()));
        assert!(sql.starts_with(" WHERE ") && sql.contains("$6"));
        assert_eq!(build_audit_where(&q(&[])).0, "");
    }

    #[test]
    fn day_parsing() {
        assert!(parse_day(Some("2026-02-30"), false).is_none());
        assert!(parse_day(Some("2026-2-3"), false).is_none());
        assert!(parse_day(Some("garbage"), true).is_none());
        assert_eq!(parse_day(Some("2026-02-03"), true).unwrap().format("%H:%M:%S%.3f").to_string(), "23:59:59.999");
        let (sql, binds) = build_audit_where(&q(&[("from", "bad"), ("to", "")]));
        assert!(sql.is_empty() && binds.is_empty());
    }
}
