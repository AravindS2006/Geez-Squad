-- CreateTable
CREATE TABLE "HealthSync" (
    "userId" TEXT NOT NULL PRIMARY KEY,
    "digest" TEXT NOT NULL,
    "expiresAt" DATETIME NOT NULL,
    "pairedAt" DATETIME,
    "syncedAt" DATETIME,
    CONSTRAINT "HealthSync_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "HealthSync_digest_key" ON "HealthSync"("digest");
