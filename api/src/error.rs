use axum::{Json, http::StatusCode, response::{IntoResponse, Response}};
use serde_json::json;

/// Error shape follows docs/API_CONVENTIONS.md: `{ "ok": false, "error": "<key>" }`.
#[allow(dead_code)] // NotFound/Forbidden are used once more endpoints exist
#[derive(Debug, thiserror::Error)]
pub enum ApiError {
    #[error("notFound")]
    NotFound,
    #[error("forbidden")]
    Forbidden,
    #[error("unauthorized")]
    Unauthorized,
    /// 422 with per-field message keys (same keys the React forms already translate).
    #[error("invalid")]
    Invalid(std::collections::HashMap<String, String>),
    /// 409 with a domain error key such as `hasEntries`, `inUse`, `lastAdmin`.
    #[error("conflict")]
    Conflict(&'static str),
    /// 400 for malformed requests that are not field validation problems.
    #[error("badRequest")]
    BadRequest(&'static str),
    #[error("database")]
    Db(#[from] sqlx::Error),
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        if let ApiError::Invalid(fields) = &self {
            return (StatusCode::UNPROCESSABLE_ENTITY, Json(json!({ "ok": false, "error": "invalid", "fieldErrors": fields }))).into_response();
        }
        let (status, key) = match &self {
            ApiError::Invalid(_) => unreachable!(),
            ApiError::Conflict(k) => (StatusCode::CONFLICT, *k),
            ApiError::BadRequest(k) => (StatusCode::BAD_REQUEST, *k),
            ApiError::NotFound => (StatusCode::NOT_FOUND, "notFound"),
            ApiError::Forbidden => (StatusCode::FORBIDDEN, "forbidden"),
            ApiError::Unauthorized => (StatusCode::UNAUTHORIZED, "unauthorized"),
            ApiError::Db(e) => {
                // Log the detail, never send it to the client.
                tracing::error!(error = %e, "database error");
                (StatusCode::INTERNAL_SERVER_ERROR, "internal")
            }
        };
        (status, Json(json!({ "ok": false, "error": key }))).into_response()
    }
}
