//! HTML to PDF with headless Chromium. Fonts and uploads are inlined, so the page needs nothing else.
use std::{
    path::{Path, PathBuf},
    sync::LazyLock,
    time::Duration,
};

use anyhow::{Context, bail};
use base64::{Engine, engine::general_purpose::STANDARD};
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::TcpListener,
    process::Command,
    sync::Semaphore,
};

/// One Chromium at a time: the server has little RAM.
static ONE_JOB: Semaphore = Semaphore::const_new(1);

macro_rules! fonts {
    ($($name:literal),+) => {
        [$(($name, include_bytes!(concat!("../../public/fonts/", $name, ".woff2")).as_slice())),+]
    };
}

/// The print @font-face rules of the web app, with each font file as a data URL.
static FONT_CSS: LazyLock<String> = LazyLock::new(|| {
    let files = fonts!(
        "inter-400", "inter-500", "inter-600", "inter-700",
        "noto-sans-tamil-400", "noto-sans-tamil-500", "noto-sans-tamil-600", "noto-sans-tamil-700",
        "noto-serif-tamil-400", "noto-serif-tamil-500", "noto-serif-tamil-600", "noto-serif-tamil-700",
        "cormorant-garamond-500", "cormorant-garamond-600", "cormorant-garamond-700"
    );
    files.iter().fold(include_str!("../../src/lib/pdf/fonts.css").to_string(), |css, (name, bytes)| {
        css.replace(&format!("\"/fonts/{name}.woff2\""), &format!("\"data:font/woff2;base64,{}\"", STANDARD.encode(bytes)))
    })
});

/// `/uploads/...` (logo, template background) as a data URL; any other value is returned unchanged.
pub fn inline_upload(url: &str) -> String {
    let inlined = url.strip_prefix('/').filter(|p| p.starts_with("uploads/") && !p.contains("..")).and_then(|rel| {
        let bytes = std::fs::read(Path::new("public").join(rel)).ok()?;
        let mime = match rel.rsplit('.').next()?.to_ascii_lowercase().as_str() {
            "png" => "image/png",
            "jpg" | "jpeg" => "image/jpeg",
            "webp" => "image/webp",
            "svg" => "image/svg+xml",
            _ => return None,
        };
        Some(format!("data:{mime};base64,{}", STANDARD.encode(bytes)))
    });
    inlined.unwrap_or_else(|| url.to_string())
}

pub struct Page {
    pub lang: String,
    pub body: String,
}

/// Mark sheets, attendance, door lists and slips, styled by the web app's print.css.
pub fn print_document(lang: &str, main: &str) -> String {
    let style = format!(
        "{}{}:where(body,h1,p,dl,dd,ul){{margin:0;padding:0}}body{{margin:0}}.pr-table{{width:calc(100% - 1px)}}",
        include_str!("../../src/app/print/sheet.css"),
        include_str!("../../src/app/print/print.css")
    );
    wrap(lang, &style, &format!(r#"<div class="print-root"><main>{main}</main></div>"#))
}

/// The same page for an imported design: pictures may only come from inside the file.
pub fn designed_document(lang: &str, main: &str) -> String {
    print_document(lang, main).replacen("<head>", r#"<head><meta http-equiv="Content-Security-Policy" content="img-src data:">"#, 1)
}

fn wrap(lang: &str, style: &str, body: &str) -> String {
    let lang = if lang == "ta" { "ta" } else { "en" };
    format!(
        "<!doctype html><html lang=\"{lang}\"><head><meta charset=\"utf-8\">\
<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'unsafe-inline'; img-src data: https:; font-src data:\">\
<style>{}</style><style>{style}</style></head><body>{body}</body></html>",
        *FONT_CSS
    )
}

/// One certificate per page. Templates are staff-authored, so the policy blocks scripts and frames.
pub fn document(pages: &[Page], css: &str, page_size: &str, orientation: &str) -> String {
    let size = match page_size.to_ascii_uppercase().as_str() {
        "LETTER" => "letter",
        "A5" => "A5",
        _ => "A4",
    };
    let turn = if orientation == "portrait" { "portrait" } else { "landscape" };
    let sections: String = pages
        .iter()
        .map(|p| format!(r#"<section class="cm-page" lang="{}">{}</section>"#, if p.lang == "ta" { "ta" } else { "en" }, p.body))
        .collect();
    let style = format!(
        "@page{{size:{size} {turn};margin:0}}html,body{{margin:0;padding:0;background:#fff;-webkit-print-color-adjust:exact}}.cm-page{{overflow:hidden}}.cm-page+.cm-page{{break-before:page}}{css}"
    );
    wrap(pages.first().map_or("en", |p| p.lang.as_str()), &style, &sections)
}

fn chromium() -> PathBuf {
    std::env::var_os("CHROMIUM_EXECUTABLE_PATH").filter(|v| !v.is_empty()).map(PathBuf::from).unwrap_or_else(|| "chromium".into())
}

/// The page is served over loopback HTTP, not file://, so nothing in it can reach local files.
pub async fn render(html: String) -> anyhow::Result<Vec<u8>> {
    let _job = ONE_JOB.acquire().await?;
    let listener = TcpListener::bind("127.0.0.1:0").await?;
    let path = format!("/{}", crate::http::new_id());
    let url = format!("http://{}{path}", listener.local_addr()?);
    let server = tokio::spawn(async move {
        while let Ok((mut socket, _)) = listener.accept().await {
            let mut buf = [0u8; 4096];
            let n = socket.read(&mut buf).await.unwrap_or(0);
            let wanted = String::from_utf8_lossy(&buf[..n]).starts_with(&format!("GET {path} "));
            let (status, body) = if wanted { ("200 OK", html.as_str()) } else { ("404 Not Found", "") };
            let head = format!("HTTP/1.1 {status}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", body.len());
            let _ = socket.write_all(head.as_bytes()).await;
            let _ = socket.write_all(body.as_bytes()).await;
            let _ = socket.shutdown().await;
        }
    });

    let dir = std::env::temp_dir().join(format!("cm-pdf-{}", crate::http::new_id()));
    tokio::fs::create_dir_all(&dir).await?;
    let out = dir.join("out.pdf");
    let child = Command::new(chromium())
        .args(["--headless", "--no-sandbox", "--disable-gpu", "--font-render-hinting=none", "--no-pdf-header-footer", "--virtual-time-budget=10000"])
        .arg(format!("--user-data-dir={}", dir.join("profile").display()))
        .arg(format!("--print-to-pdf={}", out.display()))
        .arg(&url)
        .kill_on_drop(true)
        .output();
    let run = tokio::time::timeout(Duration::from_secs(90), child).await;
    server.abort();
    let pdf = tokio::fs::read(&out).await;
    let _ = tokio::fs::remove_dir_all(&dir).await;
    let output = run.context("chromium timed out")?.context("chromium did not start (set CHROMIUM_EXECUTABLE_PATH)")?;
    match pdf {
        Ok(bytes) if output.status.success() => Ok(bytes),
        _ => bail!("chromium failed: {}", String::from_utf8_lossy(&output.stderr).chars().take(500).collect::<String>()),
    }
}
