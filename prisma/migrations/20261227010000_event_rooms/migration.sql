-- Rooms an event may use; empty = any room.
ALTER TABLE "Competition" ADD COLUMN "roomIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
