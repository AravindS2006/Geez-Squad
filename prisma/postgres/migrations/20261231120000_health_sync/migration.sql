-- CreateTable
CREATE TABLE "HealthSync" (
    "userId" TEXT NOT NULL,
    "digest" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "pairedAt" TIMESTAMP(3),
    "syncedAt" TIMESTAMP(3),

    CONSTRAINT "HealthSync_pkey" PRIMARY KEY ("userId")
);

-- CreateIndex
CREATE UNIQUE INDEX "HealthSync_digest_key" ON "HealthSync"("digest");

-- AddForeignKey
ALTER TABLE "HealthSync" ADD CONSTRAINT "HealthSync_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
