ALTER TABLE "StudioStaff" ADD COLUMN "receptionId" TEXT REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "StudioStaff" ADD COLUMN "manageBookings" BOOLEAN NOT NULL DEFAULT false;
CREATE UNIQUE INDEX "StudioStaff_receptionId_key" ON "StudioStaff"("receptionId");
