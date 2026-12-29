CREATE TABLE "CoachRecord" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "memberId" TEXT NOT NULL REFERENCES "StudioMember"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "coachId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "kind" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "notes" TEXT NOT NULL,
  "priority" TEXT NOT NULL,
  "dueOn" TEXT,
  "completedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "CoachRecord_coachId_completedAt_dueOn_idx" ON "CoachRecord"("coachId", "completedAt", "dueOn");
CREATE INDEX "CoachRecord_memberId_createdAt_idx" ON "CoachRecord"("memberId", "createdAt");
