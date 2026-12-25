-- An event can be created first and given its marking scheme later.
ALTER TABLE "Competition" ALTER COLUMN "markingSchemeId" DROP NOT NULL;
