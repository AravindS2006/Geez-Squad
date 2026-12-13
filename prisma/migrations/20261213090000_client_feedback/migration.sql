-- CreateTable
CREATE TABLE "ClientFeedback" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "studioId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "coachId" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "coachRating" INTEGER NOT NULL,
    "communicationRating" INTEGER NOT NULL,
    "workoutRating" INTEGER NOT NULL,
    "personalAttentionRating" INTEGER NOT NULL,
    "progressRating" INTEGER NOT NULL,
    "explanationRating" INTEGER NOT NULL,
    "motivationRating" INTEGER NOT NULL,
    "overallRating" INTEGER NOT NULL,
    "recommendCoach" BOOLEAN,
    "comments" TEXT NOT NULL,
    "anonymous" BOOLEAN NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" TEXT NOT NULL DEFAULT 'submitted',
    CONSTRAINT "ClientFeedback_studioId_fkey" FOREIGN KEY ("studioId") REFERENCES "Studio" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ClientFeedback_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ClientFeedback_coachId_fkey" FOREIGN KEY ("coachId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ClientFeedbackTag" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "feedbackId" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "tag" TEXT NOT NULL,
    CONSTRAINT "ClientFeedbackTag_feedbackId_fkey" FOREIGN KEY ("feedbackId") REFERENCES "ClientFeedback" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "CoachFeedbackResponse" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "feedbackId" TEXT NOT NULL,
    "coachId" TEXT NOT NULL,
    "response" TEXT NOT NULL,
    "respondedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CoachFeedbackResponse_feedbackId_fkey" FOREIGN KEY ("feedbackId") REFERENCES "ClientFeedback" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_StudioStaff" (
    "birthDate" TEXT NOT NULL DEFAULT '',
    "gender" TEXT NOT NULL DEFAULT '',
    "currentAddress" TEXT NOT NULL DEFAULT '',
    "emergencyPhone" TEXT NOT NULL DEFAULT '',
    "certification" TEXT NOT NULL DEFAULT '',
    "identityProof" TEXT NOT NULL DEFAULT '',
    "joinedOn" TEXT NOT NULL DEFAULT '',
    "experienceYears" TEXT NOT NULL DEFAULT '',
    "id" TEXT NOT NULL PRIMARY KEY,
    "studioId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL DEFAULT '',
    "phone" TEXT NOT NULL DEFAULT '',
    "role" TEXT NOT NULL,
    "specialty" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'active',
    CONSTRAINT "StudioStaff_studioId_fkey" FOREIGN KEY ("studioId") REFERENCES "Studio" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_StudioStaff" ("email", "id", "name", "phone", "role", "specialty", "status", "studioId") SELECT "email", "id", "name", "phone", "role", "specialty", "status", "studioId" FROM "StudioStaff";
DROP TABLE "StudioStaff";
ALTER TABLE "new_StudioStaff" RENAME TO "StudioStaff";
CREATE INDEX "StudioStaff_studioId_idx" ON "StudioStaff"("studioId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "ClientFeedback_studioId_coachId_idx" ON "ClientFeedback"("studioId", "coachId");

-- CreateIndex
CREATE UNIQUE INDEX "ClientFeedback_clientId_sessionId_key" ON "ClientFeedback"("clientId", "sessionId");

-- CreateIndex
CREATE UNIQUE INDEX "ClientFeedbackTag_feedbackId_category_tag_key" ON "ClientFeedbackTag"("feedbackId", "category", "tag");

-- CreateIndex
CREATE UNIQUE INDEX "CoachFeedbackResponse_feedbackId_key" ON "CoachFeedbackResponse"("feedbackId");
