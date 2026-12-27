-- Rounds are marked on paper and devices unless the organiser narrows it.
ALTER TABLE "Round" ALTER COLUMN "markSource" SET DEFAULT 'BOTH';
UPDATE "Round" SET "markSource" = 'BOTH' WHERE "markSource" = 'PAPER' AND status::text NOT IN ('LOCKED', 'PUBLISHED');
