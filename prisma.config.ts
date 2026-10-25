import { defineConfig } from "prisma/config";

try {
  process.loadEnvFile?.(".env");
} catch {
  /* .env optional (e.g. on Vercel) */
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations", seed: "tsx prisma/seed.ts" },
  datasource: { url: process.env.DIRECT_URL ?? process.env.DATABASE_URL ?? "" },
});
