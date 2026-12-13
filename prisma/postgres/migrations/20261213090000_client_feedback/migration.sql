-- AlterTable
ALTER TABLE "StudioStaff" ADD COLUMN     "birthDate" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "certification" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "currentAddress" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "emergencyPhone" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "experienceYears" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "gender" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "identityProof" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "joinedOn" TEXT NOT NULL DEFAULT '';

-- CreateTable
CREATE TABLE "ClientFeedback" (
    "id" TEXT NOT NULL,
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
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" TEXT NOT NULL DEFAULT 'submitted',

    CONSTRAINT "ClientFeedback_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClientFeedbackTag" (
    "id" TEXT NOT NULL,
    "feedbackId" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "tag" TEXT NOT NULL,

    CONSTRAINT "ClientFeedbackTag_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CoachFeedbackResponse" (
    "id" TEXT NOT NULL,
    "feedbackId" TEXT NOT NULL,
    "coachId" TEXT NOT NULL,
    "response" TEXT NOT NULL,
    "respondedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CoachFeedbackResponse_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ClientFeedback_studioId_coachId_idx" ON "ClientFeedback"("studioId", "coachId");

-- CreateIndex
CREATE UNIQUE INDEX "ClientFeedback_clientId_sessionId_key" ON "ClientFeedback"("clientId", "sessionId");

-- CreateIndex
CREATE UNIQUE INDEX "ClientFeedbackTag_feedbackId_category_tag_key" ON "ClientFeedbackTag"("feedbackId", "category", "tag");

-- CreateIndex
CREATE UNIQUE INDEX "CoachFeedbackResponse_feedbackId_key" ON "CoachFeedbackResponse"("feedbackId");

-- AddForeignKey
ALTER TABLE "ClientFeedback" ADD CONSTRAINT "ClientFeedback_studioId_fkey" FOREIGN KEY ("studioId") REFERENCES "Studio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientFeedback" ADD CONSTRAINT "ClientFeedback_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientFeedback" ADD CONSTRAINT "ClientFeedback_coachId_fkey" FOREIGN KEY ("coachId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientFeedbackTag" ADD CONSTRAINT "ClientFeedbackTag_feedbackId_fkey" FOREIGN KEY ("feedbackId") REFERENCES "ClientFeedback"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CoachFeedbackResponse" ADD CONSTRAINT "CoachFeedbackResponse_feedbackId_fkey" FOREIGN KEY ("feedbackId") REFERENCES "ClientFeedback"("id") ON DELETE CASCADE ON UPDATE CASCADE;
