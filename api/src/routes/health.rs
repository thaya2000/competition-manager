use axum::{Json, extract::State};
use serde_json::{Value, json};

use super::AppState;

/// Liveness plus a database ping. Not part of the old app; used by nginx/systemd checks.
pub async fn health(State(s): State<AppState>) -> Json<Value> {
    let db_ok = sqlx::query_scalar::<_, i32>("SELECT 1").fetch_one(&s.db).await.is_ok();
    Json(json!({
        "ok": db_ok,
        "service": "competition-manager-rs",
        "version": env!("CARGO_PKG_VERSION"),
        "db": if db_ok { "up" } else { "down" },
    }))
}
