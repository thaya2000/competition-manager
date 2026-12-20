use axum::{Router, routing::get};
use sqlx::PgPool;

mod auth;
mod editions;
mod health;
mod judge_auth;

#[derive(Clone)]
pub struct AppState {
    pub db: PgPool,
    pub cfg: std::sync::Arc<crate::config::Config>,
}

/// Paths match docs/openapi.yaml (they already start with /api).
pub fn router(state: AppState) -> Router {
    Router::new()
        .route("/api/health", get(health::health))
        .route("/api/setup/list-editions", get(editions::list_editions))
        .merge(auth::routes())
        .merge(judge_auth::routes())
        .with_state(state)
}
