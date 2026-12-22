//! Postgres fixed-window limiter on the existing "RateLimit" table (same behaviour as src/lib/rateLimit.ts).
use sqlx::PgPool;

/// Count one hit for `key`; returns true when the caller is now OVER `max` within the window.
pub async fn hit(db: &PgPool, key: &str, max: i32, window_ms: i64) -> Result<bool, sqlx::Error> {
    let count: i32 = sqlx::query_scalar(
        r#"INSERT INTO "RateLimit" (key, count, "resetAt")
           VALUES ($1, 1, now() + ($2 || ' milliseconds')::interval)
           ON CONFLICT (key) DO UPDATE SET
             count = CASE WHEN "RateLimit"."resetAt" <= now() THEN 1 ELSE "RateLimit".count + 1 END,
             "resetAt" = CASE WHEN "RateLimit"."resetAt" <= now()
                              THEN now() + ($2 || ' milliseconds')::interval ELSE "RateLimit"."resetAt" END
           RETURNING count"#,
    )
    .bind(key)
    .bind(window_ms.to_string())
    .fetch_one(db)
    .await?;
    Ok(count > max)
}

/// True when any of `keys` already has `max` or more hits in a live window (used to block before checking credentials).
pub async fn is_blocked(db: &PgPool, keys: &[String], max: i32) -> Result<bool, sqlx::Error> {
    let n: i64 = sqlx::query_scalar(
        r#"SELECT COUNT(*) FROM "RateLimit" WHERE key = ANY($1) AND "resetAt" > now() AND count >= $2"#,
    )
    .bind(keys)
    .bind(max)
    .fetch_one(db)
    .await?;
    Ok(n > 0)
}
