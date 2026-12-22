//! Judge session: signed JWT in the `cm_judge` cookie, re-validated against "AccessCode" on every request
//! (same semantics as getJudgeSession in src/lib/judge/session.ts).
use axum::{
    Json,
    extract::FromRequestParts,
    http::{HeaderMap, StatusCode, header, request::Parts},
    response::{IntoResponse, Response},
};
use chrono::{DateTime, NaiveDateTime, Utc};
use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use sha2::{Digest, Sha256};
use serde::{Deserialize, Serialize};
use serde_json::json;

use crate::{config::Config, error::ApiError, routes::AppState};

pub const JUDGE_COOKIE: &str = "cm_judge";
/// Judge endpoints all live under /api/judge, so the cookie is only sent there (not to staff endpoints
/// or page loads). Unlike the Next.js app (which posted Server Actions to /judge pages) nothing else needs it.
pub const COOKIE_PATH: &str = "/api/judge";

#[derive(Debug, Serialize, Deserialize)]
struct Claims {
    jid: String,
    cid: String,
    iat: i64,
    exp: i64,
}

/// HMAC-SHA256 (RFC 2104) built on sha2. jsonwebtoken 12 needs a crypto-backend cargo feature that is not
/// enabled in Cargo.toml, so the (tiny) HS256 JWT format is implemented here; tokens are standard JWTs.
fn hmac_sha256(key: &[u8], msg: &[u8]) -> [u8; 32] {
    let mut k = [0u8; 64];
    if key.len() > 64 {
        k[..32].copy_from_slice(&Sha256::digest(key));
    } else {
        k[..key.len()].copy_from_slice(key);
    }
    let mut inner = Sha256::new();
    inner.update(k.map(|b| b ^ 0x36));
    inner.update(msg);
    let mut outer = Sha256::new();
    outer.update(k.map(|b| b ^ 0x5c));
    outer.update(inner.finalize());
    outer.finalize().into()
}

/// Sign the session JWT; it expires at the access code's validUntil (naive UTC, as stored by Prisma).
pub fn sign_token(cfg: &Config, judge_id: &str, code_id: &str, valid_until: NaiveDateTime) -> Result<String, serde_json::Error> {
    let claims = Claims {
        jid: judge_id.into(),
        cid: code_id.into(),
        iat: Utc::now().timestamp(),
        exp: valid_until.and_utc().timestamp(),
    };
    let head = URL_SAFE_NO_PAD.encode(br#"{"alg":"HS256","typ":"JWT"}"#);
    let body = URL_SAFE_NO_PAD.encode(serde_json::to_vec(&claims)?);
    let signing_input = format!("{head}.{body}");
    let sig = URL_SAFE_NO_PAD.encode(hmac_sha256(cfg.judge_session_secret.as_bytes(), signing_input.as_bytes()));
    Ok(format!("{signing_input}.{sig}"))
}

fn verify_token(cfg: &Config, token: &str) -> Option<Claims> {
    let mut parts = token.split('.');
    let (head, body, sig) = (parts.next()?, parts.next()?, parts.next()?);
    if parts.next().is_some() {
        return None;
    }
    let header: serde_json::Value = serde_json::from_slice(&URL_SAFE_NO_PAD.decode(head).ok()?).ok()?;
    if header.get("alg")?.as_str()? != "HS256" {
        return None;
    }
    let expected = hmac_sha256(cfg.judge_session_secret.as_bytes(), format!("{head}.{body}").as_bytes());
    let given = URL_SAFE_NO_PAD.decode(sig).ok()?;
    // Constant-time comparison.
    if given.len() != expected.len() || given.iter().zip(expected.iter()).fold(0u8, |a, (x, y)| a | (x ^ y)) != 0 {
        return None;
    }
    let claims: Claims = serde_json::from_slice(&URL_SAFE_NO_PAD.decode(body).ok()?).ok()?;
    (claims.exp > Utc::now().timestamp()).then_some(claims)
}

/// `Set-Cookie` value that starts the session; the cookie expires with the code.
pub fn set_cookie_header(cfg: &Config, token: &str, valid_until: NaiveDateTime) -> String {
    let expires = DateTime::<Utc>::from_naive_utc_and_offset(valid_until, Utc).format("%a, %d %b %Y %H:%M:%S GMT");
    let max_age = (valid_until.and_utc().timestamp() - Utc::now().timestamp()).max(0);
    let secure = if cfg.secure_cookies { "; Secure" } else { "" };
    format!("{JUDGE_COOKIE}={token}; Path={COOKIE_PATH}; HttpOnly; SameSite=Lax; Max-Age={max_age}; Expires={expires}{secure}")
}

/// `Set-Cookie` value that clears the session.
pub fn clear_cookie_header(cfg: &Config) -> String {
    let secure = if cfg.secure_cookies { "; Secure" } else { "" };
    format!("{JUDGE_COOKIE}=; Path={COOKIE_PATH}; HttpOnly; SameSite=Lax; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT{secure}")
}

fn cookie_value(headers: &HeaderMap, name: &str) -> Option<String> {
    headers
        .get_all(header::COOKIE)
        .iter()
        .filter_map(|v| v.to_str().ok())
        .flat_map(|s| s.split(';'))
        .filter_map(|p| p.trim().split_once('='))
        .find(|(k, _)| *k == name)
        .map(|(_, v)| v.to_string())
}

/// An authenticated judge, rebuilt from the database on every request so revoking or expiring a code takes effect at once.
#[derive(Debug, Clone)]
#[allow(dead_code)] // consumed by the judge marking endpoints
pub struct JudgeUser {
    pub judge_id: String,
    pub judge_name: String,
    pub edition_id: String,
    pub access_code_id: String,
    pub expires_at: NaiveDateTime,
}

pub enum JudgeRejection {
    Unauthorized,
    Db(sqlx::Error),
}

impl IntoResponse for JudgeRejection {
    fn into_response(self) -> Response {
        match self {
            JudgeRejection::Unauthorized => {
                (StatusCode::UNAUTHORIZED, Json(json!({ "ok": false, "error": "unauthorized" }))).into_response()
            }
            JudgeRejection::Db(e) => ApiError::Db(e).into_response(),
        }
    }
}

impl FromRequestParts<AppState> for JudgeUser {
    type Rejection = JudgeRejection;

    async fn from_request_parts(parts: &mut Parts, state: &AppState) -> Result<Self, Self::Rejection> {
        let token = cookie_value(&parts.headers, JUDGE_COOKIE).ok_or(JudgeRejection::Unauthorized)?;
        let claims = verify_token(&state.cfg, &token).ok_or(JudgeRejection::Unauthorized)?;
        let now = Utc::now().naive_utc();
        let row: Option<(String, String, String, NaiveDateTime)> = sqlx::query_as(
            r#"SELECT a."judgeId", j.name, j."editionId", a."validUntil"
               FROM "AccessCode" a JOIN "Judge" j ON j.id = a."judgeId"
               WHERE a.id = $1 AND a."judgeId" = $2 AND a."revokedAt" IS NULL
                 AND a."validFrom" <= $3 AND a."validUntil" > $3"#,
        )
        .bind(&claims.cid)
        .bind(&claims.jid)
        .bind(now)
        .fetch_optional(&state.db)
        .await
        .map_err(JudgeRejection::Db)?;
        let (judge_id, judge_name, edition_id, expires_at) = row.ok_or(JudgeRejection::Unauthorized)?;
        Ok(JudgeUser { judge_id, judge_name, edition_id, access_code_id: claims.cid, expires_at })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn cfg() -> Config {
        Config {
            database_url: String::new(),
            bind: String::new(),
            port: 0,
            auth_secret: "a".into(),
            judge_session_secret: "unit-test-secret".into(),
            code_pepper: "p".into(),
            secure_cookies: true,
        }
    }

    #[test]
    fn hmac_rfc4231_case2() {
        // RFC 4231 test case 2: key "Jefe", data "what do ya want for nothing?"
        assert_eq!(
            hex::encode(hmac_sha256(b"Jefe", b"what do ya want for nothing?")),
            "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843"
        );
    }

    #[test]
    fn token_roundtrip_and_tamper() {
        let c = cfg();
        let until = (Utc::now() + chrono::Duration::hours(1)).naive_utc();
        let t = sign_token(&c, "j1", "c1", until).unwrap();
        let cl = verify_token(&c, &t).unwrap();
        assert_eq!((cl.jid.as_str(), cl.cid.as_str()), ("j1", "c1"));
        assert!(verify_token(&c, &format!("{t}x")).is_none());
        let mut other = cfg();
        other.judge_session_secret = "different".into();
        assert!(verify_token(&other, &t).is_none());
    }

    #[test]
    fn expired_token_rejected() {
        let c = cfg();
        let t = sign_token(&c, "j1", "c1", (Utc::now() - chrono::Duration::seconds(5)).naive_utc()).unwrap();
        assert!(verify_token(&c, &t).is_none());
    }

    #[test]
    fn cookie_flags() {
        let c = cfg();
        let h = set_cookie_header(&c, "tok", (Utc::now() + chrono::Duration::hours(1)).naive_utc());
        assert!(h.contains("HttpOnly") && h.contains("SameSite=Lax") && h.contains("Path=/api/judge") && h.ends_with("; Secure"));
        let mut hm = HeaderMap::new();
        hm.insert(header::COOKIE, "a=1; cm_judge=abc; b=2".parse().unwrap());
        assert_eq!(cookie_value(&hm, JUDGE_COOKIE).as_deref(), Some("abc"));
    }
}
