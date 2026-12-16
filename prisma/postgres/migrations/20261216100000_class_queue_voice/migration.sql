ALTER TABLE "StudioBooking" ADD COLUMN "queueOrder" INTEGER;
CREATE INDEX "StudioBooking_classId_status_queueOrder_idx" ON "StudioBooking"("classId", "status", "queueOrder");

CREATE TABLE "VoiceNote" (
    "messageId" TEXT NOT NULL PRIMARY KEY,
    "samples" BYTEA NOT NULL,
    CONSTRAINT "VoiceNote_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "DirectMessage" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
