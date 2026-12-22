mod audit;
mod auth;
mod config;
mod domain;
mod error;
mod http;
mod judge;
mod pdf;
mod rate_limit;
mod routes;
mod web;

use anyhow::Result;
use sqlx::postgres::PgPoolOptions;
use tower_http::{compression::CompressionLayer, trace::TraceLayer};
use tracing_subscriber::EnvFilter;

#[tokio::main]
async fn main() -> Result<()> {
    let _ = dotenvy::dotenv();
    tracing_subscriber::fmt()
        .with_env_filter(EnvFilter::try_from_default_env().unwrap_or_else(|_| "info,tower_http=info".into()))
        .init();

    let cfg = config::Config::from_env()?;
    let db = PgPoolOptions::new().max_connections(5).connect(&cfg.database_url).await?;
    tracing::info!("connected to database");

    let api = routes::router(routes::AppState { db, cfg: std::sync::Arc::new(cfg.clone()) });
    let web_dir = std::env::var("WEB_DIR").unwrap_or_else(|_| "../out".into());
    let app = web::attach(api, web_dir.into(), "public/uploads".into())
        .layer(CompressionLayer::new())
        .layer(TraceLayer::new_for_http());

    let addr = format!("{}:{}", cfg.bind, cfg.port);
    let listener = tokio::net::TcpListener::bind(&addr).await?;
    tracing::info!("listening on http://{addr}");
    axum::serve(listener, app).with_graceful_shutdown(shutdown()).await?;
    Ok(())
}

async fn shutdown() {
    let _ = tokio::signal::ctrl_c().await;
    tracing::info!("shutting down");
}
