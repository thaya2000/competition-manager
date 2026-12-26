-- How long an event takes: minutes per child, or minutes for the whole round. Null = set round by round.
ALTER TABLE "Competition" ADD COLUMN "timeMinutes" INTEGER;
ALTER TABLE "Competition" ADD COLUMN "timePerChild" BOOLEAN NOT NULL DEFAULT false;
