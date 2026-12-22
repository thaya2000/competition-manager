use axum::{Json, extract::State};
use axum_extra::extract::cookie::CookieJar;
use serde::Serialize;
use sqlx::FromRow;

use super::AppState;
use crate::auth::session::AuthUser;
use crate::error::ApiError;

/// `EditionListItem` in docs/openapi.yaml: the full Edition plus `_count`.
/// Any signed-in staff user may list editions (same as the old app). `currentId` follows the `cm_edition` cookie.
#[derive(Serialize, FromRow)]
#[serde(rename_all = "camelCase")]
pub struct EditionListItem {
    #[serde(flatten)]
    #[sqlx(flatten)]
    pub edition: super::edition_settings::EditionRow,
    #[serde(rename = "_count")]
    #[sqlx(flatten)]
    pub count: EditionCounts,
}

#[derive(Serialize, FromRow)]
#[serde(rename_all = "camelCase")]
pub struct EditionCounts {
    pub age_categories: i64,
    pub entries: i64,
    pub rooms: i64,
    pub marking_schemes: i64,
}

pub async fn list_editions(_user: AuthUser, State(s): State<AppState>, jar: CookieJar) -> Result<Json<serde_json::Value>, ApiError> {
    let sql = format!(
        r#"SELECT {cols},
                  (SELECT COUNT(*) FROM "AgeCategory" x WHERE x."editionId" = "Edition".id) AS age_categories,
                  (SELECT COUNT(*) FROM "Entry" x WHERE x."editionId" = "Edition".id) AS entries,
                  (SELECT COUNT(*) FROM "Room" x WHERE x."editionId" = "Edition".id) AS rooms,
                  (SELECT COUNT(*) FROM "MarkingScheme" x WHERE x."editionId" = "Edition".id) AS marking_schemes
           FROM "Edition" ORDER BY year DESC"#,
        cols = super::edition_settings::EDITION_COLS
    );
    let items: Vec<EditionListItem> = sqlx::query_as(sqlx::AssertSqlSafe(sql)).fetch_all(&s.db).await?;
    let current = super::seating::current_edition(&mut *s.db.acquire().await?, &jar).await?;
    Ok(Json(serde_json::json!({ "items": items, "currentId": current })))
}
