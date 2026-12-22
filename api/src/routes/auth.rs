//! /api/auth/* : csrf, login, logout, session.
use axum::{
    Json, Router,
    extract::State,
    http::{HeaderMap, StatusCode},
    middleware,
    response::{IntoResponse, Response},
    routing::{get, post},
};
use axum_extra::extract::cookie::CookieJar;
use serde::Deserialize;
use serde_json::json;

use super::AppState;
use crate::{
    audit::{self, Actor, AuditEntry},
    auth::{
        csrf,
        permissions::Role,
        session::{self, AuthUser},
    },
    error::ApiError,
    rate_limit,
};

const MAX_FAILED: i32 = 10;
const WINDOW_MS: i64 = 10 * 60 * 1000;

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/auth/login", post(login))
        .route("/api/auth/logout", post(logout))
        .route_layer(middleware::from_fn(csrf::require))
        .route("/api/auth/csrf", get(csrf_token))
        .route("/api/auth/session", get(current))
}

async fn csrf_token(State(st): State<AppState>, jar: CookieJar) -> (CookieJar, Json<serde_json::Value>) {
    let token = csrf::new_token();
    let jar = jar.add(csrf::cookie(token.clone(), st.cfg.secure_cookies));
    (jar, Json(json!({ "csrfToken": token })))
}

fn client_ip(h: &HeaderMap) -> String {
    let get = |k: &str| h.get(k).and_then(|v| v.to_str().ok()).map(str::trim).filter(|s| !s.is_empty());
    get("x-forwarded-for")
        .and_then(|v| v.split(',').next())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .or_else(|| get("x-real-ip").map(String::from))
        .unwrap_or_else(|| "unknown".into())
}

#[derive(Deserialize)]
struct LoginBody {
    email: String,
    password: String,
}

#[derive(sqlx::FromRow)]
struct UserRow {
    id: String,
    name: String,
    email: String,
    #[sqlx(rename = "passwordHash")]
    password_hash: String,
    role: Role,
    locale: String,
    active: bool,
}

/// A real bcrypt hash (cost 10, like the seeded ones), made once, to burn equal time when the user does not exist.
fn dummy_hash() -> &'static str {
    static H: std::sync::OnceLock<String> = std::sync::OnceLock::new();
    H.get_or_init(|| bcrypt::hash("dummy-password", 10).unwrap_or_default())
}

fn invalid() -> Response {
    (StatusCode::UNAUTHORIZED, Json(json!({ "ok": false, "error": "invalid" }))).into_response()
}

async fn login(
    State(st): State<AppState>,
    headers: HeaderMap,
    jar: CookieJar,
    Json(body): Json<LoginBody>,
) -> Result<Response, ApiError> {
    let email = body.email.trim().to_lowercase();
    let ip = client_ip(&headers);
    let keys = vec![format!("login:ip:{ip}"), format!("login:email:{email}")];

    if rate_limit::is_blocked(&st.db, &keys, MAX_FAILED).await? {
        return Ok((StatusCode::TOO_MANY_REQUESTS, Json(json!({ "ok": false, "error": "rateLimited" }))).into_response());
    }

    let user: Option<UserRow> = sqlx::query_as(
        r#"SELECT id, name, email, "passwordHash", role, locale, active FROM "User" WHERE email = $1"#,
    )
    .bind(&email)
    .fetch_optional(&st.db)
    .await?;

    let password = body.password;
    let hash = user.as_ref().map(|u| u.password_hash.clone()).unwrap_or_else(|| dummy_hash().to_string());
    // bcrypt is CPU-heavy: keep it off the async workers.
    let matches = tokio::task::spawn_blocking(move || bcrypt::verify(&password, &hash).unwrap_or(false))
        .await
        .unwrap_or(false);

    let ok_user = user.filter(|u| u.active && matches);
    let Some(u) = ok_user else {
        for k in &keys {
            rate_limit::hit(&st.db, k, MAX_FAILED, WINDOW_MS).await?;
        }
        let mut conn = st.db.acquire().await?;
        audit::write(
            &mut conn,
            AuditEntry {
                actor: Actor { kind: "system", id: None, name: None },
                action: "auth.login.failed",
                entity_type: "User",
                entity_id: "-",
                edition_id: None,
                before: None,
                after: Some(json!({ "email": email })),
                reason: None,
                ip: Some(&ip),
            },
        )
        .await?;
        return Ok(invalid());
    };

    sqlx::query(r#"UPDATE "User" SET "lastLoginAt" = now() WHERE id = $1"#).bind(&u.id).execute(&st.db).await?;
    let mut conn = st.db.acquire().await?;
    audit::write(
        &mut conn,
        AuditEntry {
            actor: Actor { kind: "user", id: Some(u.id.clone()), name: Some(u.name.clone()) },
            action: "auth.login",
            entity_type: "User",
            entity_id: &u.id,
            edition_id: None,
            before: None,
            after: None,
            reason: None,
            ip: Some(&ip),
        },
    )
    .await?;

    let token = session::sign(&st.cfg.auth_secret, &u.id, u.role, &u.locale).map_err(|e| {
        tracing::error!(error = %e, "jwt sign failed");
        ApiError::Db(sqlx::Error::Protocol("jwt".into()))
    })?;
    let jar = jar.add(session::cookie(token, st.cfg.secure_cookies));
    let user = AuthUser { id: u.id, name: u.name, email: u.email, role: u.role, locale: u.locale };
    Ok((jar, Json(json!({ "ok": true, "user": user }))).into_response())
}

pub(super) async fn logout(State(st): State<AppState>, jar: CookieJar) -> (CookieJar, Json<serde_json::Value>) {
    (jar.add(session::clear_cookie(st.cfg.secure_cookies)), Json(json!({ "ok": true })))
}

async fn current(State(st): State<AppState>, headers: HeaderMap) -> Result<Json<serde_json::Value>, ApiError> {
    let user = session::load(&headers, &st).await?;
    Ok(Json(json!({ "ok": true, "user": user })))
}
