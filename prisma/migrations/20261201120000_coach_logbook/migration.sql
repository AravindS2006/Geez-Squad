-- AlterTable
ALTER TABLE "NutritionEntry" ADD COLUMN "loggedById" TEXT;

-- AlterTable
ALTER TABLE "StudioSession" ADD COLUMN "mode" TEXT NOT NULL DEFAULT 'studio';
ALTER TABLE "StudioSession" ADD COLUMN "bodyweightKg" REAL;
