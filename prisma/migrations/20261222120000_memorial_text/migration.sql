-- Short text under the name on the public memorial pages (title and years, then highlights).
ALTER TABLE "Edition" ADD COLUMN IF NOT EXISTS "memorialText" TEXT;
ALTER TABLE "Edition" ADD COLUMN IF NOT EXISTS "memorialTextTa" TEXT;
