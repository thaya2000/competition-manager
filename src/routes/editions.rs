use axum::{Json, extract::State};
use serde::Serialize;
use sqlx::FromRow;

use super::AppState;
use crate::auth::session::AuthUser;
use crate::error::ApiError;

/// Subset of `EditionListItem` in docs/openapi.yaml. First real endpoint, to prove reading the existing database.
/// Any signed-in staff user may list editions (same as the old app).
#[derive(Serialize, FromRow)]
#[serde(rename_all = "camelCase")]
pub struct EditionListItem {
    pub id: String,
    pub year: i32,
    pub name: String,
    pub name_ta: Option<String>,
    pub status: String,
    pub start_date: Option<String>,
    pub end_date: Option<String>,
    pub venue: Option<String>,
    #[sqlx(rename = "entry_count")]
    pub entry_count: i64,
}

pub async fn list_editions(_user: AuthUser, State(s): State<AppState>) -> Result<Json<serde_json::Value>, ApiError> {
    let items: Vec<EditionListItem> = sqlx::query_as(
        r#"SELECT e.id, e.year, e.name, e."nameTa" AS name_ta, e.status::text AS status,
                  e."startDate"::text AS start_date, e."endDate"::text AS end_date, e.venue,
                  (SELECT COUNT(*) FROM "Entry" en WHERE en."editionId" = e.id) AS entry_count
           FROM "Edition" e ORDER BY e.year DESC"#,
    )
    .fetch_all(&s.db)
    .await?;
    Ok(Json(serde_json::json!({ "items": items })))
}
