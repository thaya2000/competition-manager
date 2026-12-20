//! Double-submit CSRF: cookie `cm_csrf` (readable by JS) must equal the `X-CSRF-Token` header on every unsafe request.
use axum::{
    Json,
    extract::Request,
    http::{Method, StatusCode},
    middleware::Next,
    response::{IntoResponse, Response},
};
use axum_extra::extract::cookie::{Cookie, CookieJar, SameSite};
use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use serde_json::json;

pub const CSRF_COOKIE: &str = "cm_csrf";
pub const CSRF_HEADER: &str = "x-csrf-token";

/// 32 random bytes, base64url.
pub fn new_token() -> String {
    let bytes: [u8; 32] = rand::random();
    URL_SAFE_NO_PAD.encode(bytes)
}

pub fn cookie(token: String, secure: bool) -> Cookie<'static> {
    Cookie::build((CSRF_COOKIE, token))
        .path("/")
        .http_only(false)
        .same_site(SameSite::Lax)
        .secure(secure)
        .build()
}

/// Constant-time equality (length leak only, which is fixed here).
pub fn ct_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    a.iter().zip(b).fold(0u8, |acc, (x, y)| acc | (x ^ y)) == 0
}

fn denied() -> Response {
    (StatusCode::FORBIDDEN, Json(json!({ "ok": false, "error": "csrf" }))).into_response()
}

/// Middleware: `.route_layer(axum::middleware::from_fn(csrf::require))`.
/// GET/HEAD/OPTIONS pass; everything else needs cookie == header.
pub async fn require(req: Request, next: Next) -> Response {
    if matches!(*req.method(), Method::GET | Method::HEAD | Method::OPTIONS) {
        return next.run(req).await;
    }
    let jar = CookieJar::from_headers(req.headers());
    let header = req.headers().get(CSRF_HEADER).and_then(|v| v.to_str().ok());
    match (jar.get(CSRF_COOKIE), header) {
        (Some(c), Some(h)) if !h.is_empty() && ct_eq(c.value().as_bytes(), h.as_bytes()) => next.run(req).await,
        _ => denied(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compare() {
        assert!(ct_eq(b"abc", b"abc"));
        assert!(!ct_eq(b"abc", b"abd"));
        assert!(!ct_eq(b"abc", b"ab"));
    }

    #[test]
    fn token_shape() {
        let t = new_token();
        assert_eq!(t.len(), 43);
        assert_ne!(t, new_token());
    }
}
