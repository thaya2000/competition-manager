//! Append-only audit log (same table and meaning as src/lib/audit.ts). Call inside the transaction of the change it describes.
use serde_json::Value;
use sqlx::PgConnection;

pub struct Actor {
    /// "user" | "judge" | "system"
    pub kind: &'static str,
    pub id: Option<String>,
    pub name: Option<String>,
}

pub struct AuditEntry<'a> {
    pub actor: Actor,
    pub action: &'a str,
    pub entity_type: &'a str,
    pub entity_id: &'a str,
    pub edition_id: Option<&'a str>,
    pub before: Option<Value>,
    pub after: Option<Value>,
    pub reason: Option<&'a str>,
    pub ip: Option<&'a str>,
}

pub async fn write(conn: &mut PgConnection, e: AuditEntry<'_>) -> Result<(), sqlx::Error> {
    sqlx::query(
        r#"INSERT INTO "AuditLog"
           (id, at, "actorType", "actorId", "actorName", action, "entityType", "entityId", "editionId", before, after, reason, ip)
           VALUES ($1, now(), $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)"#,
    )
    .bind(cuid2::create_id())
    .bind(e.actor.kind)
    .bind(e.actor.id)
    .bind(e.actor.name)
    .bind(e.action)
    .bind(e.entity_type)
    .bind(e.entity_id)
    .bind(e.edition_id)
    .bind(e.before)
    .bind(e.after)
    .bind(e.reason)
    .bind(e.ip)
    .execute(conn)
    .await?;
    Ok(())
}
