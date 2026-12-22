use axum::{Router, routing::get};
use sqlx::PgPool;

mod auth;
mod catalog;
mod certificates;
mod dashboard;
mod edition_settings;
mod editions;
mod guard;
mod health;
mod import_routes;
mod judge_app;
mod judge_auth;
mod judges;
mod marking;
mod marks;
mod people;
mod planning;
mod print;
mod registration;
mod results;
mod rooms_users;
mod seating;
mod shell;
mod timetable;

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
        .merge(planning::routes())
        .merge(seating::routes())
        .merge(judges::routes())
        .merge(marks::routes())
        .merge(judge_app::routes())
        .merge(results::routes())
        .merge(certificates::routes())
        .merge(dashboard::routes())
        .merge(print::routes())
        .merge(shell::routes())
        .merge(timetable::routes())
        .with_state(state)
}
