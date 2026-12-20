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
    #[error("database")]
    Db(#[from] sqlx::Error),
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        let (status, key) = match &self {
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
