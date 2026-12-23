-- A small round picture for the top bar, apart from the logo used on public pages and certificates.
ALTER TABLE "Edition" ADD COLUMN IF NOT EXISTS "avatarUrl" TEXT;
