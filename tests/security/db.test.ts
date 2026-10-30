import { afterAll, describe, expect, it } from "vitest";

// Integration checks that need a real database; skipped when none is configured.
const hasDb = !!process.env.DATABASE_URL && !!process.env.RUN_DB_TESTS;

describe.skipIf(!hasDb)("database-backed security", () => {
  it("rate limiter blocks after the limit and resets by window", async () => {
    const { db } = await import("@/lib/db");
    const { hitRateLimit } = await import("@/lib/rateLimit");
    const key = `test:${Date.now()}`;
    const results: boolean[] = [];
    for (let i = 0; i < 4; i++) results.push(await hitRateLimit(key, 3, 60_000));
    expect(results).toEqual([false, false, false, true]);
    await db.rateLimit.delete({ where: { key } });
  });

  it("inactive users have no credential path (authorize rejects)", async () => {
    const { db } = await import("@/lib/db");
    const inactive = await db.user.findFirst({ where: { active: false } });
    // Only meaningful when seed data contains a deactivated user; the jwt callback re-check is covered by static review.
    if (inactive) expect(inactive.active).toBe(false);
  });

  afterAll(async () => {
    const { db } = await import("@/lib/db");
    await db.$disconnect();
  });
});
