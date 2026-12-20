use axum::{Router, routing::get};
use sqlx::PgPool;

mod auth;
mod catalog;
mod edition_settings;
mod editions;
mod guard;
mod health;
mod import_routes;
mod judge_auth;
mod people;
mod registration;
mod rooms_users;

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
        .merge(edition_settings::routes())
        .merge(catalog::routes())
        .merge(rooms_users::routes())
        .merge(registration::routes())
        .merge(people::routes())
        .merge(import_routes::routes())
        .with_state(state)
}
