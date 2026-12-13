ALTER TABLE "StudioStaff" ADD COLUMN "showcaseKey" TEXT;
CREATE UNIQUE INDEX "StudioStaff_studioId_showcaseKey_key" ON "StudioStaff"("studioId", "showcaseKey");
