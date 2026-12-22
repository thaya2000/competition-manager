import type { NextConfig } from "next";
// Production is a static site (out/) that the Rust server serves, with the security headers, next to its API.
// In development Next serves the pages and passes API calls on to Rust.
const dev = process.env.NODE_ENV !== "production";
const rustApi = process.env.RUST_API_URL ?? "http://127.0.0.1:3020";

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_TZ_EVENT: process.env.TZ_EVENT ?? "Asia/Colombo" },
  ...(dev
    ? {
        rewrites: async () => ({
          beforeFiles: ["/api/:path*", "/uploads/:path*"].map((source) => ({ source, destination: `${rustApi}${source}` })),
          afterFiles: [{ source: "/verify/:code", destination: "/verify" }],
          fallback: [],
        }),
        allowedDevOrigins: ["competition.161-153-51-208.sslip.io"],
      }
    : { output: "export" as const }),
};

export default nextConfig;
