//! Staff session: HS256 JWT in the `cm_session` cookie, plus the `AuthUser` extractor.
//!
//! Design note: the plan allowed re-reading the "User" row at most once per 60 s (`checked_at`).
//! We take the simpler option: the extractor re-reads the row on EVERY request (one primary-key
//! query), so deactivation, role and locale changes apply immediately. `checked_at` is still in
//! the claims for compatibility but is not used to skip the check.
use axum::{extract::FromRequestParts, http::request::Parts};
use axum_extra::extract::cookie::{Cookie, CookieJar};
use jsonwebtoken::{Algorithm, DecodingKey, EncodingKey, Header, Validation, decode, encode};
use serde::{Deserialize, Serialize};

use super::permissions::{Action, Role, can};
use crate::{error::ApiError, routes::AppState};

pub const SESSION_COOKIE: &str = "cm_session";
const MAX_AGE_SECS: i64 = 12 * 60 * 60;

#[derive(Debug, Serialize, Deserialize)]
pub struct Claims {
    pub uid: String,
    pub role: Role,
    pub locale: String,
    pub iat: i64,
    pub exp: i64,
    pub checked_at: i64,
}

pub fn sign(secret: &str, uid: &str, role: Role, locale: &str) -> Result<String, jsonwebtoken::errors::Error> {
    let now = chrono::Utc::now().timestamp();
    let c = Claims { uid: uid.into(), role, locale: locale.into(), iat: now, exp: now + MAX_AGE_SECS, checked_at: now };
    encode(&Header::new(Algorithm::HS256), &c, &EncodingKey::from_secret(secret.as_bytes())?)
}

pub fn verify(secret: &str, token: &str) -> Option<Claims> {
    let mut v = Validation::new(Algorithm::HS256);
    v.set_required_spec_claims(&["exp"]);
    decode::<Claims>(token, &DecodingKey::from_secret(secret.as_bytes()).ok()?, &v).ok().map(|d| d.claims)
}

fn build(value: &str, max_age: i64, secure: bool) -> Cookie<'static> {
    // `time` is not a direct dependency, so Max-Age is set by parsing the header form.
    let raw = format!(
        "{SESSION_COOKIE}={value}; Path=/; HttpOnly; SameSite=Lax; Max-Age={max_age}{}",
        if secure { "; Secure" } else { "" }
    );
    Cookie::parse(raw).expect("static cookie format is valid")
}

pub fn cookie(token: String, secure: bool) -> Cookie<'static> {
    build(&token, MAX_AGE_SECS, secure)
}

pub fn clear_cookie(secure: bool) -> Cookie<'static> {
    build("", 0, secure)
}

#[derive(Debug, Clone, Serialize)]
pub struct AuthUser {
    pub id: String,
    pub name: String,
    pub email: String,
    pub role: Role,
    pub locale: String,
}

impl AuthUser {
    /// 403 `forbidden` unless this user's role may perform `action`.
    #[allow(dead_code)] // used by endpoints once they are protected
    pub fn require(&self, action: Action) -> Result<(), ApiError> {
        if can(self.role, action) { Ok(()) } else { Err(ApiError::Forbidden) }
    }
}

#[derive(sqlx::FromRow)]
struct Row {
    id: String,
    name: String,
    email: String,
    role: Role,
    locale: String,
    active: bool,
}

/// Verify the cookie and the live user row; `None` when absent/invalid/inactive.
pub async fn load(parts_headers: &axum::http::HeaderMap, state: &AppState) -> Result<Option<AuthUser>, sqlx::Error> {
    let jar = CookieJar::from_headers(parts_headers);
    let Some(c) = jar.get(SESSION_COOKIE) else { return Ok(None) };
    let Some(claims) = verify(&state.cfg.auth_secret, c.value()) else { return Ok(None) };
    let row: Option<Row> =
        sqlx::query_as(r#"SELECT id, name, email, role, locale, active FROM "User" WHERE id = $1"#)
            .bind(&claims.uid)
            .fetch_optional(&state.db)
            .await?;
    Ok(row.filter(|r| r.active).map(|r| AuthUser { id: r.id, name: r.name, email: r.email, role: r.role, locale: r.locale }))
}

impl FromRequestParts<AppState> for AuthUser {
    type Rejection = ApiError;

    async fn from_request_parts(parts: &mut Parts, state: &AppState) -> Result<Self, ApiError> {
        load(&parts.headers, state).await?.ok_or(ApiError::Unauthorized)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn roundtrip_and_tamper() {
        let t = sign("secret-one", "u1", Role::Organizer, "en").unwrap();
        let c = verify("secret-one", &t).unwrap();
        assert_eq!(c.uid, "u1");
        assert_eq!(c.role, Role::Organizer);
        assert!(verify("secret-two", &t).is_none());
        assert!(verify("secret-one", "garbage").is_none());
    }
}
