//! Serves the built front end (`pnpm build` writes it to out/) and uploaded files, with the security headers.
use std::path::{Path, PathBuf};

use axum::{
    Router,
    extract::Request,
    http::{HeaderName, HeaderValue, Uri, header},
    middleware::{self, Next},
    response::Response,
};
use tower_http::services::{ServeDir, ServeFile};

/// Next injects inline start-up scripts, hence 'unsafe-inline'. 'self' framing: the print center previews PDFs in iframes.
const CSP: &str = "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; \
font-src 'self' data:; connect-src 'self'; frame-src 'self'; frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action 'self'";
/// An uploaded SVG must never run script.
const UPLOAD_CSP: &str = "default-src 'none'; style-src 'unsafe-inline'; sandbox";

/// Adds the site to the API router: everything that is not an API route.
pub fn attach(app: Router, web: PathBuf, uploads: PathBuf) -> Router {
    let pages = ServeDir::new(&web).not_found_service(ServeFile::new(web.join("404.html")));
    let site = Router::new()
        .fallback_service(pages)
        .layer(middleware::from_fn(move |req: Request, next: Next| {
            let web = web.clone();
            async move { next.run(to_page(req, &web)).await }
        }));
    app.nest_service("/uploads", Router::new().fallback_service(ServeDir::new(uploads)))
        .fallback_service(site)
        .layer(middleware::from_fn(headers))
}

/// `/dashboard` is the file dashboard.html; every `/verify/<code>` is the one verify page.
fn to_page(mut req: Request, web: &Path) -> Request {
    let path = req.uri().path().trim_end_matches('/');
    let file = if path.starts_with("/verify/") { "/verify" } else { path };
    let file = if file.is_empty() { "/index" } else { file };
    let plain = !file.rsplit('/').next().unwrap_or_default().contains('.') && !file.split('/').any(|p| p == "..");
    if plain && web.join(format!("{}.html", &file[1..])).is_file() {
        let query = req.uri().query().map(|q| format!("?{q}")).unwrap_or_default();
        if let Ok(uri) = format!("{file}.html{query}").parse::<Uri>() {
            *req.uri_mut() = uri;
        }
    }
    req
}

async fn headers(req: Request, next: Next) -> Response {
    let path = req.uri().path().to_string();
    let mut res = next.run(req).await;
    let h = res.headers_mut();
    let set = |h: &mut axum::http::HeaderMap, k: HeaderName, v: &'static str| {
        h.insert(k, HeaderValue::from_static(v));
    };
    set(h, header::X_CONTENT_TYPE_OPTIONS, "nosniff");
    set(h, header::REFERRER_POLICY, "strict-origin-when-cross-origin");
    set(h, header::X_FRAME_OPTIONS, "SAMEORIGIN");
    set(h, header::STRICT_TRANSPORT_SECURITY, "max-age=63072000; includeSubDomains");
    set(h, HeaderName::from_static("permissions-policy"), "camera=(), microphone=(), geolocation=(), payment=()");
    if !path.starts_with("/api/") {
        set(h, header::CONTENT_SECURITY_POLICY, if path.starts_with("/uploads/") { UPLOAD_CSP } else { CSP });
        // Built assets have the content hash in their name; pages must be checked again after a deploy.
        let cache = if path.starts_with("/_next/static/") { "public, max-age=31536000, immutable" } else { "no-cache" };
        set(h, header::CACHE_CONTROL, cache);
    }
    res
}
