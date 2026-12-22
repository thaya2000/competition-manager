import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const dev = process.env.NODE_ENV !== "production";

// Next injects inline bootstrap scripts, so script-src needs 'unsafe-inline' (a nonce would force dynamic rendering everywhere).
// frame-ancestors 'self': the print center previews PDFs/HTML in same-origin iframes; no other site may frame the app.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  `connect-src 'self'${dev ? " ws: wss:" : ""}`,
  "frame-src 'self'",
  "frame-ancestors 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

// Endpoint groups already moved to the Rust API. The rest is still served by Next.
const rustApi = process.env.RUST_API_URL ?? "http://127.0.0.1:3020";
const onRust = ["/api/auth/:path*", "/api/shell/:path*", "/api/dashboard", "/api/board", "/api/public/:path*",
  "/api/users/:path*", "/api/audit/:path*", "/api/settings/:path*", "/api/export/:path*",
  "/api/setup/:path*", "/api/edition/:path*", "/api/categories/:path*", "/api/competitions/:path*",
  "/api/rooms/:path*", "/api/schemes/:path*", "/api/certificates/:path*", "/api/marks/:path*", "/api/judges/:path*", "/api/judge/:path*",
  "/api/registration/:path*", "/api/people/:path*", "/api/people-search/:path*", "/api/entries/:path*", "/api/import/:path*", "/api/planning/:path*", "/api/rounds/:path*", "/api/advancement/:path*", "/api/seating/:path*", "/api/print/:path*", "/api/pdf", "/api/results/:path*", "/api/timetable/:path*"];

const nextConfig: NextConfig = {
  rewrites: async () => ({
    beforeFiles: onRust.map((source) => ({ source, destination: `${rustApi}${source}` })),
    afterFiles: [],
    fallback: [],
  }),
  allowedDevOrigins: ["competition.161-153-51-208.sslip.io"],
  serverExternalPackages: ["@sparticuz/chromium", "puppeteer-core", "@prisma/client", "exceljs"],
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "X-Frame-Options", value: "SAMEORIGIN" },
        { key: "Content-Security-Policy", value: csp },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
        { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
      ],
    },
    // Locally stored uploads (dev) must never run script even if someone uploads a hostile SVG.
    {
      source: "/uploads/:path*",
      headers: [{ key: "Content-Security-Policy", value: "default-src 'none'; style-src 'unsafe-inline'; sandbox" }],
    },
  ],
};

export default withNextIntl(nextConfig);
