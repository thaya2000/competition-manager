-- Every event has a time: two hours for the whole round unless changed.
UPDATE "Round" r SET "durationMinutes" = 120 FROM "Competition" k
 WHERE k.id = r."competitionId" AND k."timeMinutes" IS NULL AND r.status::text IN ('DRAFT', 'SEATED');
UPDATE "Competition" SET "timeMinutes" = 120, "timePerChild" = false WHERE "timeMinutes" IS NULL;
ALTER TABLE "Competition" ALTER COLUMN "timeMinutes" SET DEFAULT 120, ALTER COLUMN "timeMinutes" SET NOT NULL;
