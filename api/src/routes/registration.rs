//! Registration (src/server/actions/registration.ts + services/registrationCore.ts + queries/people-search.ts).
//! Entry list/detail/update/status/reissue/export live in `registration_entries.rs`.
use std::collections::HashMap;

use axum::{
    Json, Router,
    extract::{Query, State},
    http::StatusCode,
    response::{IntoResponse, Response},
    routing::{get, post},
};
use axum_extra::extract::cookie::CookieJar;
use serde::Serialize;
use serde_json::{Value, json};
use sqlx::{PgConnection, Row};

use super::{AppState, guard::csrf_guarded};
use crate::{
    audit::{self, Actor, AuditEntry},
    auth::{permissions::Action, session::AuthUser},
    domain::{
        duplicates::{DuplicateCandidate, PersonRef, find_duplicates, normalize_name},
        index_number::{IndexParts, SequenceScope, format_index_number, sequence_key},
        people_rank::{RankablePerson, parse_query, score_person},
    },
    error::ApiError,
    http::new_id,
};

#[path = "registration_entries.rs"]
mod registration_entries;

pub fn routes() -> Router<AppState> {
    csrf_guarded(
        Router::new()
            .route("/api/registration/create-registration", post(create_registration))
            .route("/api/registration/search-people-action", get(search_people_action))
            .route("/api/registration/search-schools-action", get(search_schools_action))
            .route("/api/registration/check-duplicates-action", get(check_duplicates_action))
            .route("/api/registration/get-person-match-action", get(get_person_match_action))
            .merge(registration_entries::routes()),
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

/// `{ ok:false, error:key }` with a chosen status.
fn key_err(status: StatusCode, key: &str) -> Response {
    (status, Json(json!({ "ok": false, "error": key }))).into_response()
}

/// zod-style 422 from a list of dotted field paths.
fn invalid_paths(paths: Vec<String>) -> ApiError {
    ApiError::Invalid(paths.into_iter().map(|p| (p, "invalid".to_string())).collect())
}

fn push_once(errs: &mut Vec<String>, p: &str) {
    if !errs.iter().any(|e| e == p) {
        errs.push(p.to_string());
    }
}

/// zod `z.string().trim().min(1).max(max)` (required).
fn zreq(obj: &Value, key: &str, path: &str, max: usize, errs: &mut Vec<String>) -> Option<String> {
    match obj.get(key).and_then(Value::as_str).map(str::trim) {
        Some(t) if !t.is_empty() && jslen(t) <= max => Some(t.to_string()),
        _ => {
            push_once(errs, path);
            None
        }
    }
}

/// zod `optionalText(max)`: trims, empty/missing -> None; null or non-string is invalid.
fn zopt(obj: &Value, key: &str, path: &str, max: usize, errs: &mut Vec<String>) -> Option<String> {
    match obj.get(key) {
        None => None,
        Some(Value::String(s)) => {
            let t = s.trim();
            if jslen(t) > max {
                push_once(errs, path);
                None
            } else if t.is_empty() {
                None
            } else {
                Some(t.to_string())
            }
        }
        _ => {
            push_once(errs, path);
            None
        }
    }
}

/// `z.string().min(1)` (not trimmed).
fn zid(obj: &Value, key: &str, path: &str, errs: &mut Vec<String>) -> Option<String> {
    match obj.get(key).and_then(Value::as_str) {
        Some(s) if !s.is_empty() => Some(s.to_string()),
        _ => {
            push_once(errs, path);
            None
        }
    }
}

/// Real calendar date `YYYY-MM-DD`, not in the future (UTC).
fn valid_dob(s: &str) -> bool {
    let b = s.as_bytes();
    if b.len() != 10 || b[4] != b'-' || b[7] != b'-' || !b.iter().enumerate().all(|(i, c)| i == 4 || i == 7 || c.is_ascii_digit()) {
        return false;
    }
    match chrono::NaiveDate::parse_from_str(s, "%Y-%m-%d") {
        Ok(d) => d.format("%Y-%m-%d").to_string() == s && d <= chrono::Utc::now().date_naive(),
        Err(_) => false,
    }
}

/// `z.array(z.string().min(1))` with min length 1 and optional max.
fn zid_array(obj: &Value, key: &str, max: Option<usize>, errs: &mut Vec<String>) -> Vec<String> {
    let Some(arr) = obj.get(key).and_then(Value::as_array) else {
        push_once(errs, key);
        return vec![];
    };
    if arr.is_empty() || max.is_some_and(|m| arr.len() > m) {
        push_once(errs, key);
    }
    let mut out = Vec::new();
    for (i, v) in arr.iter().enumerate() {
        match v.as_str() {
            Some(s) if !s.is_empty() => out.push(s.to_string()),
            _ => push_once(errs, &format!("{key}.{i}")),
        }
    }
    out
}

/// Current edition: `cm_edition` cookie, else newest non-archived, else newest (src/lib/edition.ts). Returns (id, year).
async fn current_edition(c: &mut PgConnection, jar: &CookieJar) -> Result<Option<(String, i32)>, sqlx::Error> {
    if let Some(ck) = jar.get("cm_edition") {
        if let Some(e) = sqlx::query_as::<_, (String, i32)>(r#"SELECT id, year FROM "Edition" WHERE id=$1"#).bind(ck.value()).fetch_optional(&mut *c).await? {
            return Ok(Some(e));
        }
    }
    let all: Vec<(String, i32, String)> = sqlx::query_as(r#"SELECT id, year, status::text FROM "Edition" ORDER BY year DESC"#).fetch_all(c).await?;
    Ok(all.iter().find(|e| e.2 != "ARCHIVED").or(all.first()).map(|e| (e.0.clone(), e.1)))
}

/// Next index number (services/indexNumber.ts): one INSERT .. ON CONFLICT DO UPDATE takes the counter row lock, so
/// concurrent registrations serialise on it. First use seeds from the highest existing indexSeq in scope.
async fn allocate_index(
    c: &mut PgConnection,
    edition_id: &str,
    year: i32,
    pattern: &str,
    scope: SequenceScope,
    category_id: &str,
    category_code: &str,
) -> Result<(String, i32), sqlx::Error> {
    let key = sequence_key(scope, category_code);
    let sql = if scope == SequenceScope::Category {
        r#"INSERT INTO "IndexCounter" ("editionId","scopeKey","nextValue")
           VALUES ($1,$2,(SELECT COALESCE(MAX("indexSeq"),0) FROM "Entry" WHERE "editionId"=$1 AND "ageCategoryId"=$3) + 2)
           ON CONFLICT ("editionId","scopeKey") DO UPDATE SET "nextValue" = "IndexCounter"."nextValue" + 1
           RETURNING ("IndexCounter"."nextValue" - 1)::int"#
    } else {
        r#"INSERT INTO "IndexCounter" ("editionId","scopeKey","nextValue")
           VALUES ($1,$2,(SELECT COALESCE(MAX("indexSeq"),0) FROM "Entry" WHERE "editionId"=$1 AND $3::text IS NOT NULL) + 2)
           ON CONFLICT ("editionId","scopeKey") DO UPDATE SET "nextValue" = "IndexCounter"."nextValue" + 1
           RETURNING ("IndexCounter"."nextValue" - 1)::int"#
    };
    let seq: i32 = sqlx::query_scalar(sql).bind(edition_id).bind(&key).bind(category_id).fetch_one(c).await?;
    let number = format_index_number(pattern, &IndexParts { year: year as i64, category_code: category_code.to_string(), seq: seq as i64 });
    Ok((number, seq))
}

fn scope_of(s: &str) -> SequenceScope {
    if s == "EDITION" { SequenceScope::Edition } else { SequenceScope::Category }
}

// ───────────────────────── create-registration ─────────────────────────

struct PersonIn {
    first_name: String,
    last_name: String,
    first_name_ta: Option<String>,
    last_name_ta: Option<String>,
    date_of_birth: String,
    phone: Option<String>,
    email: Option<String>,
    guardian_name: Option<String>,
    guardian_phone: Option<String>,
    address: Option<String>,
}

struct RegIn {
    person_id: Option<String>,
    person: PersonIn,
    school: String,
    grade: String,
    age_category_id: String,
    competition_ids: Vec<String>,
    certificate_locale: String,
    notes: Option<String>,
}

fn parse_person(p: &Value, prefix: &str, errs: &mut Vec<String>) -> PersonIn {
    let f = |k: &str| format!("{prefix}{k}");
    let first_name = zreq(p, "firstName", &f("firstName"), 100, errs).unwrap_or_default();
    let last_name = zreq(p, "lastName", &f("lastName"), 100, errs).unwrap_or_default();
    let first_name_ta = zopt(p, "firstNameTa", &f("firstNameTa"), 100, errs);
    let last_name_ta = zopt(p, "lastNameTa", &f("lastNameTa"), 100, errs);
    let dob = match p.get("dateOfBirth").and_then(Value::as_str) {
        Some(s) if valid_dob(s) => s.to_string(),
        _ => {
            push_once(errs, &f("dateOfBirth"));
            String::new()
        }
    };
    let email = zopt(p, "email", &f("email"), 200, errs);
    if email.as_deref().is_some_and(|e| !e.contains('@')) {
        push_once(errs, &f("email"));
    }
    PersonIn {
        first_name,
        last_name,
        first_name_ta,
        last_name_ta,
        date_of_birth: dob,
        phone: zopt(p, "phone", &f("phone"), 30, errs),
        email,
        guardian_name: zopt(p, "guardianName", &f("guardianName"), 150, errs),
        guardian_phone: zopt(p, "guardianPhone", &f("guardianPhone"), 30, errs),
        address: zopt(p, "address", &f("address"), 300, errs),
    }
}

/// registrationInputSchema (src/components/register/schema.ts).
fn parse_registration(v: &Value) -> Result<RegIn, Vec<String>> {
    let mut errs: Vec<String> = Vec::new();
    if !v.is_object() {
        return Err(vec![String::new()]);
    }
    let person_id = match v.get("personId") {
        None => None,
        Some(Value::String(s)) if !s.is_empty() => Some(s.clone()),
        _ => {
            push_once(&mut errs, "personId");
            None
        }
    };
    let person_v = v.get("person").filter(|p| p.is_object());
    let person = match person_v {
        Some(p) => parse_person(p, "person.", &mut errs),
        None => {
            push_once(&mut errs, "person");
            parse_person(&Value::Null, "person.", &mut Vec::new())
        }
    };
    let school = zreq(v, "school", "school", 200, &mut errs).unwrap_or_default();
    let grade = zreq(v, "grade", "grade", 50, &mut errs).unwrap_or_default();
    let age_category_id = zid(v, "ageCategoryId", "ageCategoryId", &mut errs).unwrap_or_default();
    let competition_ids = zid_array(v, "competitionIds", Some(50), &mut errs);
    let certificate_locale = match v.get("certificateLocale") {
        None => "en".to_string(),
        Some(Value::String(s)) if s == "en" || s == "ta" => s.clone(),
        _ => {
            push_once(&mut errs, "certificateLocale");
            "en".into()
        }
    };
    let notes = zopt(v, "notes", "notes", 500, &mut errs);
    if !errs.is_empty() {
        return Err(errs);
    }
    Ok(RegIn { person_id, person, school, grade, age_category_id, competition_ids, certificate_locale, notes })
}

enum RegFail {
    Edition,
    Category,
    Competitions,
    PersonNotFound,
    AlreadyRegistered(String),
}

struct RegOk {
    entry_id: String,
    index_number: String,
    person_id: String,
    person_code: String,
    person_name: String,
}

/// services/personCode.ts: advisory lock + max+1.
async fn allocate_person_code(c: &mut PgConnection) -> Result<String, sqlx::Error> {
    sqlx::query("SELECT pg_advisory_xact_lock(727001)").execute(&mut *c).await?;
    let max: Option<i32> = sqlx::query_scalar(r#"SELECT MAX(CAST(SUBSTRING("personCode" FROM 3) AS INTEGER))::int FROM "Person" WHERE "personCode" ~ '^P-[0-9]+$'"#)
        .fetch_one(c)
        .await?;
    Ok(format!("P-{:05}", max.unwrap_or(0) + 1))
}

/// services/registrationCore.ts `registerEntry`: all checks before the first write.
async fn register_entry(
    c: &mut PgConnection,
    input: &RegIn,
    edition_id: &str,
    user: &AuthUser,
) -> Result<Result<RegOk, RegFail>, sqlx::Error> {
    let Some(ed) = sqlx::query(r#"SELECT year, status::text AS status, "indexPattern", "sequenceScope"::text AS scope FROM "Edition" WHERE id=$1"#)
        .bind(edition_id)
        .fetch_optional(&mut *c)
        .await?
    else {
        return Ok(Err(RegFail::Edition));
    };
    if ed.get::<String, _>("status") == "ARCHIVED" {
        return Ok(Err(RegFail::Edition));
    }
    let year: i32 = ed.get("year");
    let pattern: String = ed.get("indexPattern");
    let scope = scope_of(&ed.get::<String, _>("scope"));

    let Some((cat_id, cat_code)) = sqlx::query_as::<_, (String, String)>(r#"SELECT id, code FROM "AgeCategory" WHERE id=$1 AND "editionId"=$2"#)
        .bind(&input.age_category_id)
        .bind(edition_id)
        .fetch_optional(&mut *c)
        .await?
    else {
        return Ok(Err(RegFail::Category));
    };

    let mut comp_ids: Vec<String> = Vec::new();
    for id in &input.competition_ids {
        if !comp_ids.contains(id) {
            comp_ids.push(id.clone());
        }
    }
    let found: i64 = sqlx::query_scalar(r#"SELECT COUNT(*) FROM "Competition" WHERE id = ANY($1) AND "ageCategoryId"=$2"#).bind(&comp_ids).bind(&cat_id).fetch_one(&mut *c).await?;
    if found as usize != comp_ids.len() {
        return Ok(Err(RegFail::Competitions));
    }

    let existing = match &input.person_id {
        Some(pid) => {
            let r = sqlx::query(
                r#"SELECT id, "personCode", "firstName","lastName","firstNameTa","lastNameTa","dateOfBirth"::text AS dob, phone,email,"guardianName","guardianPhone",address, to_jsonb("Person") AS j
                   FROM "Person" WHERE id=$1 FOR UPDATE"#,
            )
            .bind(pid)
            .fetch_optional(&mut *c)
            .await?;
            match r {
                Some(r) => Some(r),
                None => return Ok(Err(RegFail::PersonNotFound)),
            }
        }
        None => None,
    };
    if let Some(r) = &existing {
        let pid: String = r.get("id");
        if let Some(dup) = sqlx::query_scalar::<_, String>(r#"SELECT id FROM "Entry" WHERE "editionId"=$1 AND "personId"=$2"#).bind(edition_id).bind(&pid).fetch_optional(&mut *c).await? {
            return Ok(Err(RegFail::AlreadyRegistered(dup)));
        }
    }

    let p = &input.person;
    let person_data = json!({
        "firstName": p.first_name, "lastName": p.last_name, "firstNameTa": p.first_name_ta, "lastNameTa": p.last_name_ta,
        "dateOfBirth": p.date_of_birth, "phone": p.phone, "email": p.email, "guardianName": p.guardian_name, "guardianPhone": p.guardian_phone,
        "address": p.address, "firstNameNorm": normalize_name(&p.first_name), "lastNameNorm": normalize_name(&p.last_name),
    });
    let first_norm = normalize_name(&p.first_name);
    let last_norm = normalize_name(&p.last_name);

    let (person_id, person_code);
    if let Some(r) = existing {
        person_id = r.get::<String, _>("id");
        person_code = r.get::<String, _>("personCode");
        let changed = r.get::<String, _>("firstName") != p.first_name
            || r.get::<String, _>("lastName") != p.last_name
            || r.get::<Option<String>, _>("firstNameTa") != p.first_name_ta
            || r.get::<Option<String>, _>("lastNameTa") != p.last_name_ta
            || r.get::<Option<String>, _>("phone") != p.phone
            || r.get::<Option<String>, _>("email") != p.email
            || r.get::<Option<String>, _>("guardianName") != p.guardian_name
            || r.get::<Option<String>, _>("guardianPhone") != p.guardian_phone
            || r.get::<Option<String>, _>("address") != p.address
            || r.get::<String, _>("dob") != p.date_of_birth;
        if changed {
            sqlx::query(
                r#"UPDATE "Person" SET "firstName"=$2,"lastName"=$3,"firstNameTa"=$4,"lastNameTa"=$5,"dateOfBirth"=$6::date,phone=$7,"guardianName"=$8,"guardianPhone"=$9,address=$10,
                   "firstNameNorm"=$11,"lastNameNorm"=$12,email=$13,"updatedAt"=now() WHERE id=$1"#,
            )
            .bind(&person_id).bind(&p.first_name).bind(&p.last_name).bind(&p.first_name_ta).bind(&p.last_name_ta).bind(&p.date_of_birth)
            .bind(&p.phone).bind(&p.guardian_name).bind(&p.guardian_phone).bind(&p.address).bind(&first_norm).bind(&last_norm).bind(&p.email)
            .execute(&mut *c)
            .await?;
            let mut before: Value = r.get("j");
            before["dateOfBirth"] = json!(r.get::<String, _>("dob"));
            audit::write(c, AuditEntry { actor: actor(user), action: "person.update", entity_type: "Person", entity_id: &person_id, edition_id: Some(edition_id), before: Some(before), after: Some(person_data), reason: None, ip: None }).await?;
        }
    } else {
        person_code = allocate_person_code(c).await?;
        person_id = new_id();
        sqlx::query(
            r#"INSERT INTO "Person" (id,"personCode","firstName","lastName","firstNameTa","lastNameTa","dateOfBirth",phone,"guardianName","guardianPhone",address,"firstNameNorm","lastNameNorm","updatedAt",email)
               VALUES ($1,$2,$3,$4,$5,$6,$7::date,$8,$9,$10,$11,$12,$13,now(),$14)"#,
        )
        .bind(&person_id).bind(&person_code).bind(&p.first_name).bind(&p.last_name).bind(&p.first_name_ta).bind(&p.last_name_ta).bind(&p.date_of_birth)
        .bind(&p.phone).bind(&p.guardian_name).bind(&p.guardian_phone).bind(&p.address).bind(&first_norm).bind(&last_norm).bind(&p.email)
        .execute(&mut *c)
        .await?;
        let mut after = person_data;
        after["personCode"] = json!(person_code);
        audit::write(c, AuditEntry { actor: actor(user), action: "person.create", entity_type: "Person", entity_id: &person_id, edition_id: Some(edition_id), before: None, after: Some(after), reason: None, ip: None }).await?;
    }

    let (index_number, seq) = allocate_index(c, edition_id, year, &pattern, scope, &cat_id, &cat_code).await?;
    let entry_id = new_id();
    sqlx::query(
        r#"INSERT INTO "Entry" (id,"editionId","personId","ageCategoryId","indexNumber","indexSeq",school,grade,"certificateLocale",notes,source,"createdById","updatedAt")
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'MANUAL'::"EntrySource",$11,now())"#,
    )
    .bind(&entry_id).bind(edition_id).bind(&person_id).bind(&cat_id).bind(&index_number).bind(seq).bind(&input.school).bind(&input.grade)
    .bind(&input.certificate_locale).bind(&input.notes).bind(&user.id)
    .execute(&mut *c)
    .await?;
    for comp in &comp_ids {
        sqlx::query(r#"INSERT INTO "Participation" (id,"entryId","competitionId") VALUES ($1,$2,$3)"#).bind(new_id()).bind(&entry_id).bind(comp).execute(&mut *c).await?;
    }
    audit::write(
        c,
        AuditEntry {
            actor: actor(user), action: "entry.create", entity_type: "Entry", entity_id: &entry_id, edition_id: Some(edition_id), before: None, reason: None, ip: None,
            after: Some(json!({ "indexNumber": index_number, "personId": person_id, "personCode": person_code, "ageCategory": cat_code,
                "school": input.school, "grade": input.grade, "competitionIds": comp_ids, "source": "MANUAL" })),
        },
    )
    .await?;
    Ok(Ok(RegOk { entry_id, index_number, person_id, person_code, person_name: format!("{} {}", p.first_name, p.last_name) }))
}

async fn create_registration(State(s): State<AppState>, user: AuthUser, jar: CookieJar, Json(body): Json<Value>) -> Result<Response, ApiError> {
    user.require(Action::RegistrationWrite)?;
    let input = parse_registration(&body).map_err(invalid_paths)?;
    let mut tx = s.db.begin().await?;
    let Some((edition_id, _)) = current_edition(&mut tx, &jar).await? else { return Ok(key_err(StatusCode::NOT_FOUND, "noEdition")) };

    match register_entry(&mut tx, &input, &edition_id, &user).await {
        Ok(Ok(r)) => {
            tx.commit().await?;
            Ok(Json(json!({ "ok": true, "entryId": r.entry_id, "indexNumber": r.index_number, "personId": r.person_id,
                "personCode": r.person_code, "personName": r.person_name }))
            .into_response())
        }
        Ok(Err(f)) => Ok(match f {
            RegFail::Edition => key_err(StatusCode::UNPROCESSABLE_ENTITY, "edition"),
            RegFail::Category => key_err(StatusCode::UNPROCESSABLE_ENTITY, "category"),
            RegFail::Competitions => key_err(StatusCode::UNPROCESSABLE_ENTITY, "competitions"),
            RegFail::PersonNotFound => key_err(StatusCode::NOT_FOUND, "personNotFound"),
            RegFail::AlreadyRegistered(id) => (StatusCode::CONFLICT, Json(json!({ "ok": false, "error": "alreadyRegistered", "entryId": id }))).into_response(),
        }),
        // Two staff saving the same person at once: the loser hits the one-entry-per-edition constraint (P2002 in the TS).
        Err(sqlx::Error::Database(e)) if e.is_unique_violation() => Err(ApiError::Conflict("alreadyRegistered")),
        Err(e) => {
            tracing::error!(error = %e, "createRegistration failed");
            Ok(key_err(StatusCode::INTERNAL_SERVER_ERROR, "failed"))
        }
    }
}

// ───────────────────────── people search ─────────────────────────

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct PersonDetails {
    id: String,
    person_code: String,
    first_name: String,
    last_name: String,
    first_name_ta: Option<String>,
    last_name_ta: Option<String>,
    date_of_birth: String,
    phone: Option<String>,
    email: Option<String>,
    guardian_name: Option<String>,
    guardian_phone: Option<String>,
    address: Option<String>,
    #[serde(skip)]
    first_name_norm: String,
    #[serde(skip)]
    last_name_norm: String,
}

impl PersonRef for PersonDetails {
    fn id(&self) -> Option<&str> {
        Some(&self.id)
    }
    fn first_name(&self) -> &str {
        &self.first_name
    }
    fn last_name(&self) -> &str {
        &self.last_name
    }
    fn date_of_birth(&self) -> Option<&str> {
        Some(&self.date_of_birth)
    }
    fn phone(&self) -> Option<&str> {
        self.phone.as_deref()
    }
}

const PERSON_COLS: &str = r#"id, "personCode", "firstName", "lastName", "firstNameTa", "lastNameTa", "dateOfBirth"::text AS dob, phone, email, "guardianName", "guardianPhone", address, "firstNameNorm", "lastNameNorm""#;

fn person_from_row(r: &sqlx::postgres::PgRow) -> PersonDetails {
    PersonDetails {
        id: r.get("id"),
        person_code: r.get("personCode"),
        first_name: r.get("firstName"),
        last_name: r.get("lastName"),
        first_name_ta: r.get("firstNameTa"),
        last_name_ta: r.get("lastNameTa"),
        date_of_birth: r.get("dob"),
        phone: r.get("phone"),
        email: r.get("email"),
        guardian_name: r.get("guardianName"),
        guardian_phone: r.get("guardianPhone"),
        address: r.get("address"),
        first_name_norm: r.get("firstNameNorm"),
        last_name_norm: r.get("lastNameNorm"),
    }
}

/// Last entry from another edition and the entry in the target edition, per person.
async fn attach_history(c: &mut PgConnection, ids: &[String], edition_id: Option<&str>) -> Result<HashMap<String, (Value, Value)>, sqlx::Error> {
    let mut out: HashMap<String, (Value, Value)> = ids.iter().map(|i| (i.clone(), (Value::Null, Value::Null))).collect();
    if ids.is_empty() {
        return Ok(out);
    }
    let rows = sqlx::query(
        r#"SELECT e.id, e."personId", e."editionId", e."indexNumber", e.school, e.grade, ed.year, a.name, a."nameTa"
           FROM "Entry" e JOIN "Edition" ed ON ed.id=e."editionId" JOIN "AgeCategory" a ON a.id=e."ageCategoryId"
           WHERE e."personId" = ANY($1) ORDER BY ed.year DESC, e."createdAt" DESC"#,
    )
    .bind(ids)
    .fetch_all(c)
    .await?;
    for r in rows {
        let slot = out.get_mut(&r.get::<String, _>("personId")).expect("person id requested");
        if Some(r.get::<String, _>("editionId").as_str()) == edition_id {
            slot.1 = json!({ "entryId": r.get::<String, _>("id"), "indexNumber": r.get::<String, _>("indexNumber") });
        } else if slot.0.is_null() {
            slot.0 = json!({ "year": r.get::<i32, _>("year"), "school": r.get::<String, _>("school"), "grade": r.get::<String, _>("grade"),
                "categoryName": r.get::<String, _>("name"), "categoryNameTa": r.get::<Option<String>, _>("nameTa") });
        }
    }
    Ok(out)
}

fn match_json(p: &PersonDetails, score: i32, hist: &(Value, Value)) -> Value {
    let mut v = serde_json::to_value(p).expect("serialisable");
    v["score"] = json!(score);
    v["last"] = hist.0.clone();
    v["registered"] = hist.1.clone();
    v
}

fn q_param(m: &HashMap<String, String>, k: &str, max: usize) -> String {
    m.get(k).map(|s| s.chars().take(max).collect()).unwrap_or_default()
}

async fn search_people_value(c: &mut PgConnection, query: &str, edition_id: Option<&str>) -> Result<Vec<Value>, sqlx::Error> {
    let q = parse_query(query);
    if jslen(&q.raw) < 2 {
        return Ok(vec![]);
    }
    let limit = 8usize;
    let mut binds: Vec<String> = Vec::new();
    let mut ors: Vec<String> = Vec::new();
    let bind = |binds: &mut Vec<String>, v: &str| {
        binds.push(v.to_string());
        binds.len()
    };
    if let Some(code) = &q.code {
        let n = bind(&mut binds, code);
        ors.push(format!(r#""personCode" = ${n}"#));
    }
    if let Some(dob) = &q.dob {
        let n = bind(&mut binds, dob);
        ors.push(format!(r#""dateOfBirth" = ${n}::date"#));
    }
    if q.digits.len() >= 4 {
        let n = bind(&mut binds, &q.digits);
        ors.push(format!(r#"strpos(phone, ${n}) > 0 OR strpos("guardianPhone", ${n}) > 0"#));
        if q.digits != q.raw {
            let n = bind(&mut binds, &q.raw);
            ors.push(format!(r#"strpos(phone, ${n}) > 0 OR strpos("guardianPhone", ${n}) > 0"#));
        }
    }
    if !q.tokens.is_empty() && q.code.is_none() && q.dob.is_none() {
        let mut ands = Vec::new();
        for t in &q.tokens {
            let n = bind(&mut binds, t);
            ands.push(format!(
                r#"(strpos("firstNameNorm", ${n}) > 0 OR strpos("lastNameNorm", ${n}) > 0 OR strpos(lower("firstNameTa"), lower(${n})) > 0 OR strpos(lower("lastNameTa"), lower(${n})) > 0)"#
            ));
        }
        ors.push(format!("({})", ands.join(" AND ")));
    }
    if ors.is_empty() {
        return Ok(vec![]);
    }
    let sql = format!(r#"SELECT {PERSON_COLS} FROM "Person" WHERE ({}) LIMIT {}"#, ors.join(") OR ("), limit * 4);
    let mut qy = sqlx::query(sqlx::AssertSqlSafe(sql));
    for b in &binds {
        qy = qy.bind(b.as_str());
    }
    let rows = qy.fetch_all(&mut *c).await?;
    let mut ranked: Vec<(PersonDetails, i32, Option<String>, Option<String>)> = Vec::new();
    for r in &rows {
        let d = person_from_row(r);
        let mut score = score_person(
            &q,
            &RankablePerson {
                person_code: d.person_code.clone(),
                first_name_norm: d.first_name_norm.clone(),
                last_name_norm: d.last_name_norm.clone(),
                date_of_birth: d.date_of_birth.clone(),
                phone: d.phone.clone(),
                guardian_phone: d.guardian_phone.clone(),
            },
        );
        if score == 0 {
            // Tamil-script matches are not covered by the normalised English fields.
            let ta = format!("{} {}", d.first_name_ta.clone().unwrap_or_default(), d.last_name_ta.clone().unwrap_or_default()).to_lowercase();
            if !q.tokens.is_empty() && q.tokens.iter().all(|t| ta.contains(t.as_str())) {
                score = 100;
            }
        }
        if score > 0 {
            ranked.push((d, score, None, None));
        }
    }
    ranked.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.last_name_norm.cmp(&b.0.last_name_norm)));
    ranked.truncate(limit);
    let ids: Vec<String> = ranked.iter().map(|r| r.0.id.clone()).collect();
    let hist = attach_history(c, &ids, edition_id).await?;
    Ok(ranked.iter().map(|(p, score, _, _)| match_json(p, *score, &hist[&p.id])).collect())
}

async fn search_people_action(State(s): State<AppState>, user: AuthUser, jar: CookieJar, Query(m): Query<HashMap<String, String>>) -> Result<Json<Value>, ApiError> {
    user.require(Action::RegistrationWrite)?;
    let mut c = s.db.acquire().await?;
    let ed = current_edition(&mut c, &jar).await?.map(|e| e.0);
    let items = search_people_value(&mut c, &q_param(&m, "query", 100), ed.as_deref()).await?;
    Ok(Json(json!({ "items": items })))
}

async fn search_schools_action(State(s): State<AppState>, user: AuthUser, Query(m): Query<HashMap<String, String>>) -> Result<Json<Value>, ApiError> {
    user.require(Action::RegistrationWrite)?;
    let q = q_param(&m, "query", 100).trim().to_string();
    // with nothing typed this is the whole list, for the dropdown
    let items: Vec<String> = sqlx::query_scalar(
        r#"SELECT school FROM "Entry" WHERE $1 = '' OR strpos(lower(school), lower($1)) > 0 GROUP BY school ORDER BY school LIMIT 200"#,
    )
    .bind(&q)
    .fetch_all(&s.db)
    .await?;
    Ok(Json(json!({ "items": items })))
}

/// personInputSchema.pick({firstName,lastName,dateOfBirth,phone}); invalid input yields empty lists.
async fn check_duplicates_action(State(s): State<AppState>, user: AuthUser, Query(m): Query<HashMap<String, String>>) -> Result<Json<Value>, ApiError> {
    user.require(Action::RegistrationWrite)?;
    let obj: Value = Value::Object(m.iter().map(|(k, v)| (k.clone(), Value::String(v.clone()))).collect());
    let mut errs = Vec::new();
    let first = zreq(&obj, "firstName", "firstName", 100, &mut errs);
    let last = zreq(&obj, "lastName", "lastName", 100, &mut errs);
    let dob = obj.get("dateOfBirth").and_then(Value::as_str).filter(|d| valid_dob(d)).map(str::to_string);
    let phone = zopt(&obj, "phone", "phone", 30, &mut errs);
    let (Some(first), Some(last), Some(dob), true) = (first, last, dob, errs.is_empty()) else {
        return Ok(Json(json!({ "exact": [], "likely": [] })));
    };

    // duplicateCandidates: same DOB, same phone (last 6 digits / raw), up to 200 rows.
    let mut ors = vec![r#""dateOfBirth" = $1::date"#.to_string()];
    let digits: String = phone.as_deref().unwrap_or("").chars().filter(char::is_ascii_digit).collect();
    let mut binds = vec![dob.clone()];
    if digits.len() >= 6 {
        binds.push(digits[digits.len() - 6..].to_string());
        ors.push(format!("strpos(phone, ${}) > 0", binds.len()));
        let raw = phone.as_deref().unwrap_or("").trim().to_string();
        if raw != digits {
            binds.push(raw);
            ors.push(format!("strpos(phone, ${}) > 0", binds.len()));
        }
    }
    let sql = format!(r#"SELECT {PERSON_COLS} FROM "Person" WHERE {} LIMIT 200"#, ors.join(" OR "));
    let mut qy = sqlx::query(sqlx::AssertSqlSafe(sql));
    for b in &binds {
        qy = qy.bind(b.as_str());
    }
    let pool: Vec<PersonDetails> = qy.fetch_all(&s.db).await?.iter().map(person_from_row).collect();
    let cand = DuplicateCandidate { id: None, first_name: first, last_name: last, date_of_birth: Some(dob), phone };
    let r = find_duplicates(&cand, &pool);
    Ok(Json(json!({ "exact": r.exact, "likely": r.likely })))
}

async fn get_person_match_action(State(s): State<AppState>, user: AuthUser, jar: CookieJar, Query(m): Query<HashMap<String, String>>) -> Result<Json<Value>, ApiError> {
    user.require(Action::RegistrationWrite)?;
    let id = m.get("id").filter(|v| !v.is_empty()).ok_or_else(|| invalid_paths(vec!["id".into()]))?;
    let mut c = s.db.acquire().await?;
    let ed = current_edition(&mut c, &jar).await?.map(|e| e.0);
    let r = sqlx::query(sqlx::AssertSqlSafe(format!(r#"SELECT {PERSON_COLS} FROM "Person" WHERE id=$1"#))).bind(id).fetch_optional(&mut *c).await?.ok_or(ApiError::NotFound)?;
    let p = person_from_row(&r);
    let hist = attach_history(&mut c, std::slice::from_ref(&p.id), ed.as_deref()).await?;
    Ok(Json(match_json(&p, 0, &hist[&p.id])))
}
