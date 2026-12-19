-- CreateEnum
CREATE TYPE "SocialLinkPlatform" AS ENUM ('LINKEDIN', 'INSTAGRAM', 'WEBSITE', 'CERTIFICATE', 'OTHER');

-- CreateTable
CREATE TABLE "user_social_links" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "platform" "SocialLinkPlatform" NOT NULL,
    "label" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_social_links_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "user_social_links_userId_idx" ON "user_social_links"("userId");

-- CreateIndex
CREATE INDEX "user_social_links_userId_displayOrder_idx" ON "user_social_links"("userId", "displayOrder");

-- AddForeignKey
ALTER TABLE "user_social_links" ADD CONSTRAINT "user_social_links_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
