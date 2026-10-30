import { describe, expect, it } from "vitest";

// Integration test: needs a migrated Postgres. Skipped when DATABASE_URL is not set.
describe.skipIf(!process.env.DATABASE_URL)("allocateIndex (database)", () => {
  it("never hands out the same sequence under parallel registrations", async () => {
    const { db } = await import("@/lib/db");
    const { allocateIndex } = await import("./indexNumber");
    const year = 9000 + Math.floor(Math.random() * 900);
    const edition = await db.edition.create({
      data: { year, name: `test-${year}`, sequenceScope: "EDITION", indexPattern: "{YY}-{SEQ:4}" },
    });
    const cat = await db.ageCategory.create({ data: { editionId: edition.id, code: "TT", name: "Test" } });
    try {
      const results = await Promise.all(
        Array.from({ length: 25 }, () =>
          db.$transaction((tx) => allocateIndex(tx, edition, cat)),
        ),
      );
      const seqs = results.map((r) => r.seq).sort((a, b) => a - b);
      expect(new Set(seqs).size).toBe(25);
      expect(seqs[0]).toBe(1);
      expect(seqs[24]).toBe(25);
    } finally {
      await db.edition.delete({ where: { id: edition.id } });
      await db.$disconnect();
    }
  }, 30_000);
});
