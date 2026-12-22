//! Judge one-day-code / QR-link sign-in (port of src/lib/judge/signin.ts, src/app/judge/link/route.ts).
use axum::{
    Json, Router,
    extract::{Query, State},
    http::{HeaderMap, HeaderValue, StatusCode, header},
    response::{IntoResponse, Response},
    routing::{get, post},
};
use chrono::{NaiveDateTime, Utc};
use serde::Deserialize;
use serde_json::json;

use super::AppState;
use crate::{
    audit::{self, Actor, AuditEntry},
    error::ApiError,
    judge::{
        codes,
        session::{self, JudgeUser},
    },
    rate_limit,
};

const MAX_ATTEMPTS: i32 = 10;
const WINDOW_MS: i64 = 10 * 60 * 1000;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum SignInError {
    Invalid,
    Rate,
    Expired,
    Revoked,
    NotYet,
}

impl SignInError {
    fn key(self) -> &'static str {
        match self {
            Self::Invalid => "invalid",
            Self::Rate => "rate",
            Self::Expired => "expired",
            Self::Revoked => "revoked",
            Self::NotYet => "notYet",
        }
    }
    fn status(self) -> StatusCode {
        if self == Self::Rate { StatusCode::TOO_MANY_REQUESTS } else { StatusCode::UNAUTHORIZED }
    }
}

enum Fail {
    Sign(SignInError),
    Api(ApiError),
}
impl From<sqlx::Error> for Fail {
    fn from(e: sqlx::Error) -> Self {
        Fail::Api(ApiError::Db(e))
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Kind {
    Code,
    Token,
}
impl Kind {
    fn name(self) -> &'static str {
        match self {
            Kind::Code => "code",
            Kind::Token => "token",
        }
    }
}

fn client_ip(h: &HeaderMap) -> String {
    h.get("x-forwarded-for")
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.split(',').next())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .or_else(|| h.get("x-real-ip").and_then(|v| v.to_str().ok()).map(str::trim).filter(|s| !s.is_empty()))
        .unwrap_or("unknown")
        .to_string()
}

/// Shared by the code form and the QR link. Returns the `Set-Cookie` value on success.
async fn sign_in(state: &AppState, headers: &HeaderMap, kind: Kind, raw: &str) -> Result<String, Fail> {
    let value = match kind {
        Kind::Code => codes::normalize_code(raw),
        Kind::Token => raw.trim().to_string(),
    };
    if value.is_empty() || value.len() > 200 {
        return Err(Fail::Sign(SignInError::Invalid));
    }
    let ip = client_ip(headers);
    let prefix: String = value.chars().take(4).collect();
    // Only failed guesses count: a venue's judges share one public IP and all sign in at the same time.
    let keys = vec![format!("judge:ip:{ip}"), format!("judge:prefix:{}:{prefix}", kind.name())];
    if rate_limit::is_blocked(&state.db, &keys, MAX_ATTEMPTS).await? {
        return Err(Fail::Sign(SignInError::Rate));
    }
    let miss = async {
        for k in &keys {
            rate_limit::hit(&state.db, k, MAX_ATTEMPTS, WINDOW_MS).await?;
        }
        Err::<String, Fail>(Fail::Sign(SignInError::Invalid))
    };

    if kind == Kind::Code && value.len() != codes::CODE_LENGTH {
        return miss.await;
    }
    let pepper = &state.cfg.code_pepper;
    let (sql, hash) = match kind {
        Kind::Code => (
            r#"SELECT a.id, a."judgeId", j.name, j."editionId", a."validFrom", a."validUntil", a."revokedAt"
               FROM "AccessCode" a JOIN "Judge" j ON j.id = a."judgeId" WHERE a."codeHash" = $1"#,
            codes::hash_code(&value, pepper),
        ),
        Kind::Token => (
            r#"SELECT a.id, a."judgeId", j.name, j."editionId", a."validFrom", a."validUntil", a."revokedAt"
               FROM "AccessCode" a JOIN "Judge" j ON j.id = a."judgeId" WHERE a."linkTokenHash" = $1"#,
            codes::hash_link_token(&value, pepper),
        ),
    };
    type Row = (String, String, String, String, NaiveDateTime, NaiveDateTime, Option<NaiveDateTime>);
    let Some((id, judge_id, judge_name, edition_id, valid_from, valid_until, revoked_at)) =
        sqlx::query_as::<_, Row>(sql).bind(hash).fetch_optional(&state.db).await?
    else {
        return miss.await;
    };
    let now = Utc::now().naive_utc();
    if revoked_at.is_some() {
        return Err(Fail::Sign(SignInError::Revoked));
    }
    if valid_until <= now {
        return Err(Fail::Sign(SignInError::Expired));
    }
    if valid_from > now {
        return Err(Fail::Sign(SignInError::NotYet));
    }

    let mut tx = state.db.begin().await?;
    sqlx::query(r#"UPDATE "AccessCode" SET "lastUsedAt" = $1 WHERE id = $2"#).bind(now).bind(&id).execute(&mut *tx).await?;
    audit::write(
        &mut tx,
        AuditEntry {
            actor: Actor { kind: "judge", id: Some(judge_id.clone()), name: Some(judge_name) },
            action: "judge.signin",
            entity_type: "AccessCode",
            entity_id: &id,
            edition_id: Some(&edition_id),
            before: None,
            after: Some(json!({ "via": kind.name() })),
            reason: None,
            ip: Some(&ip),
        },
    )
    .await?;
    tx.commit().await?;

    let token = session::sign_token(&state.cfg, &judge_id, &id, valid_until).map_err(|e| {
        tracing::error!(error = %e, "judge jwt signing failed");
        Fail::Api(ApiError::Db(sqlx::Error::Protocol("jwt".into())))
    })?;
    Ok(session::set_cookie_header(&state.cfg, &token, valid_until))
}

fn with_cookie(mut res: Response, cookie: &str) -> Response {
    if let Ok(v) = HeaderValue::from_str(cookie) {
        res.headers_mut().append(header::SET_COOKIE, v);
    }
    res
}

fn fail_response(f: Fail) -> Response {
    match f {
        Fail::Sign(e) => (e.status(), Json(json!({ "ok": false, "error": e.key() }))).into_response(),
        Fail::Api(e) => e.into_response(),
    }
}

#[derive(Deserialize)]
struct CodeBody {
    /// The spec calls this field `raw`.
    #[serde(default, alias = "raw")]
    code: String,
}

async fn sign_in_with_code(State(state): State<AppState>, headers: HeaderMap, Json(body): Json<CodeBody>) -> Response {
    match sign_in(&state, &headers, Kind::Code, &body.code).await {
        Ok(cookie) => with_cookie(Json(json!({ "ok": true })).into_response(), &cookie),
        Err(f) => fail_response(f),
    }
}

#[derive(Deserialize)]
struct LinkQuery {
    token: Option<String>,
    /// Legacy name used by the Next.js QR links.
    t: Option<String>,
}

fn redirect(to: &str) -> Response {
    (StatusCode::FOUND, [(header::LOCATION, to.to_string())]).into_response()
}

async fn link(State(state): State<AppState>, headers: HeaderMap, Query(q): Query<LinkQuery>) -> Response {
    let token = q.token.or(q.t).unwrap_or_default();
    match sign_in(&state, &headers, Kind::Token, &token).await {
        Ok(cookie) => with_cookie(redirect("/judge"), &cookie),
        Err(Fail::Sign(e)) => redirect(&format!("/judge?error={}", e.key())),
        Err(Fail::Api(e)) => e.into_response(),
    }
}

async fn sign_out(State(state): State<AppState>) -> Response {
    with_cookie(Json(json!({ "ok": true })).into_response(), &session::clear_cookie_header(&state.cfg))
}

async fn current(judge: JudgeUser) -> Json<serde_json::Value> {
    Json(json!({
        "ok": true,
        "judge": {
            "id": judge.judge_id,
            "name": judge.judge_name,
            "editionId": judge.edition_id,
            "expiresAt": judge.expires_at.and_utc().to_rfc3339_opts(chrono::SecondsFormat::Millis, true),
        }
    }))
}

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/judge/sign-in-with-code", post(sign_in_with_code))
        .route("/api/judge/link", get(link))
        .route("/api/judge/sign-out", post(sign_out))
        .route("/api/judge/sign-out-judge", post(sign_out))
        .route("/api/judge/session", get(current))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ip_extraction() {
        let mut h = HeaderMap::new();
        assert_eq!(client_ip(&h), "unknown");
        h.insert("x-real-ip", "9.9.9.9".parse().unwrap());
        assert_eq!(client_ip(&h), "9.9.9.9");
        h.insert("x-forwarded-for", "1.2.3.4, 5.6.7.8".parse().unwrap());
        assert_eq!(client_ip(&h), "1.2.3.4");
    }

    #[test]
    fn error_mapping() {
        assert_eq!(SignInError::Rate.status(), StatusCode::TOO_MANY_REQUESTS);
        assert_eq!(SignInError::NotYet.status(), StatusCode::UNAUTHORIZED);
        assert_eq!(SignInError::NotYet.key(), "notYet");
    }
}
