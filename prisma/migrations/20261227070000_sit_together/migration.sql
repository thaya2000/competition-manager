-- Age groups of this event may sit in one room at the same time (same code, same edition).
ALTER TABLE "Competition" ADD COLUMN "sitTogether" BOOLEAN NOT NULL DEFAULT false;
