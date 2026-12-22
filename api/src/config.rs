use anyhow::{Context, Result};

#[derive(Clone, Debug)]
pub struct Config {
    pub database_url: String,
    pub bind: String,
    pub port: u16,
    pub auth_secret: String,
    pub judge_session_secret: String,
    pub code_pepper: String,
    /// Cookies get the Secure flag when this starts with https.
    pub secure_cookies: bool,
}

impl Config {
    pub fn from_env() -> Result<Self> {
        let raw = std::env::var("DATABASE_URL").context("DATABASE_URL is not set")?;
        // The Next.js app uses Prisma-style URLs with `?schema=public`; sqlx does not know that parameter.
        let database_url = raw.split('?').next().unwrap_or(&raw).to_string();
        let need = |k: &str| std::env::var(k).with_context(|| format!("{k} is not set"));
        let app_url = std::env::var("APP_URL").unwrap_or_default();
        Ok(Self {
            auth_secret: need("AUTH_SECRET")?,
            judge_session_secret: need("JUDGE_SESSION_SECRET")?,
            code_pepper: need("CODE_PEPPER")?,
            secure_cookies: app_url.starts_with("https"),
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
