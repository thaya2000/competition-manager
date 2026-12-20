use axum::{Router, routing::get};
use sqlx::PgPool;

mod editions;
mod health;

#[derive(Clone)]
pub struct AppState {
    pub db: PgPool,
}

/// Paths match docs/openapi.yaml (they already start with /api).
pub fn router(state: AppState) -> Router {
    Router::new()
        .route("/api/health", get(health::health))
        .route("/api/setup/list-editions", get(editions::list_editions))
        .with_state(state)
}
