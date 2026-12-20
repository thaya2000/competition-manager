//! Small helpers shared by all endpoint files.
use axum::Json;
use serde_json::{Value, json};

/// `{ "ok": true }`
pub fn ok() -> Json<Value> {
    Json(json!({ "ok": true }))
}

/// `{ "ok": true, "id": "..." }` for create endpoints.
pub fn ok_id(id: &str) -> Json<Value> {
    Json(json!({ "ok": true, "id": id }))
}

/// New primary key (the old app used Prisma cuid(); any unique string works).
pub fn new_id() -> String {
    cuid2::create_id()
}
