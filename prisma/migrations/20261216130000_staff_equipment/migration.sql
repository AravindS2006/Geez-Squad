CREATE TABLE "StaffDay" (
 "id" TEXT NOT NULL PRIMARY KEY,
 "staffId" TEXT NOT NULL REFERENCES "StudioStaff"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "date" TEXT NOT NULL,
 "start" TEXT NOT NULL,
 "finish" TEXT NOT NULL,
 "status" TEXT NOT NULL
);
CREATE UNIQUE INDEX "StaffDay_staffId_date_key" ON "StaffDay"("staffId","date");
CREATE TABLE "StaffPay" (
 "id" TEXT NOT NULL PRIMARY KEY,
 "staffId" TEXT NOT NULL REFERENCES "StudioStaff"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "month" TEXT NOT NULL,
 "salaryPaise" INTEGER NOT NULL,
 "commissionPaise" INTEGER NOT NULL,
 "paidOn" TEXT
);
CREATE UNIQUE INDEX "StaffPay_staffId_month_key" ON "StaffPay"("staffId","month");
CREATE TABLE "StudioAsset" (
 "id" TEXT NOT NULL PRIMARY KEY,
 "studioId" TEXT NOT NULL REFERENCES "Studio"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "label" TEXT NOT NULL,
 "tag" TEXT NOT NULL,
 "status" TEXT NOT NULL,
 "due" TEXT NOT NULL
);
CREATE UNIQUE INDEX "StudioAsset_studioId_tag_key" ON "StudioAsset"("studioId","tag");
CREATE TABLE "AssetService" (
 "id" TEXT NOT NULL PRIMARY KEY,
 "assetId" TEXT NOT NULL REFERENCES "StudioAsset"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "date" TEXT NOT NULL,
 "note" TEXT NOT NULL,
 "costPaise" INTEGER NOT NULL
);
CREATE INDEX "AssetService_assetId_date_idx" ON "AssetService"("assetId","date");
