use anyhow::{Context, Result};

#[derive(Clone, Debug)]
pub struct Config {
    pub database_url: String,
    pub bind: String,
    pub port: u16,
}

impl Config {
    pub fn from_env() -> Result<Self> {
        let raw = std::env::var("DATABASE_URL").context("DATABASE_URL is not set")?;
        // The Next.js app uses Prisma-style URLs with `?schema=public`; sqlx does not know that parameter.
        let database_url = raw.split('?').next().unwrap_or(&raw).to_string();
        Ok(Self {
            database_url,
            // Loopback by default: nginx is the only public entry point.
            bind: std::env::var("BIND").unwrap_or_else(|_| "127.0.0.1".into()),
            port: std::env::var("PORT")
                .ok()
                .map(|p| p.parse())
                .transpose()
                .context("PORT must be a number")?
                .unwrap_or(3020),
        })
    }
}
