-- CreateEnum
CREATE TYPE "CommentTargetType" AS ENUM ('JOB', 'EVENT', 'ANNOUNCEMENT');

-- AlterTable: threads moderation columns
ALTER TABLE "threads" ADD COLUMN "moderatedAt" TIMESTAMP(3),
ADD COLUMN "moderatedById" TEXT,
ADD COLUMN "moderationNote" TEXT,
ADD COLUMN "moderationStatus" "ModerationStatus" NOT NULL DEFAULT 'APPROVED';

-- AlterTable: events moderation columns
ALTER TABLE "events" ADD COLUMN "moderatedAt" TIMESTAMP(3),
ADD COLUMN "moderatedById" TEXT,
ADD COLUMN "moderationNote" TEXT,
ADD COLUMN "moderationStatus" "ModerationStatus" NOT NULL DEFAULT 'APPROVED';

-- AlterTable: thread_replies nesting + pin
ALTER TABLE "thread_replies" ADD COLUMN "isPinned" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "parentId" TEXT;

-- CreateTable: thread_reply_likes
CREATE TABLE "thread_reply_likes" (
    "id" TEXT NOT NULL,
    "replyId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "thread_reply_likes_pkey" PRIMARY KEY ("id")
);

-- CreateTable: content_comments
CREATE TABLE "content_comments" (
    "id" TEXT NOT NULL,
    "targetType" "CommentTargetType" NOT NULL,
    "targetId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "parentId" TEXT,
    "content" TEXT NOT NULL,
    "isPinned" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "content_comments_pkey" PRIMARY KEY ("id")
);

-- CreateTable: content_comment_likes
CREATE TABLE "content_comment_likes" (
    "id" TEXT NOT NULL,
    "commentId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "content_comment_likes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "threads_moderationStatus_idx" ON "threads"("moderationStatus");

-- CreateIndex
CREATE INDEX "events_moderationStatus_idx" ON "events"("moderationStatus");

-- CreateIndex
CREATE INDEX "thread_replies_parentId_idx" ON "thread_replies"("parentId");

-- CreateIndex
CREATE INDEX "thread_reply_likes_replyId_idx" ON "thread_reply_likes"("replyId");

-- CreateIndex
CREATE UNIQUE INDEX "thread_reply_likes_replyId_userId_key" ON "thread_reply_likes"("replyId", "userId");

-- CreateIndex
CREATE INDEX "content_comments_targetType_targetId_createdAt_idx" ON "content_comments"("targetType", "targetId", "createdAt");

-- CreateIndex
CREATE INDEX "content_comments_parentId_idx" ON "content_comments"("parentId");

-- CreateIndex
CREATE INDEX "content_comment_likes_commentId_idx" ON "content_comment_likes"("commentId");

-- CreateIndex
CREATE UNIQUE INDEX "content_comment_likes_commentId_userId_key" ON "content_comment_likes"("commentId", "userId");

-- AddForeignKey
ALTER TABLE "threads" ADD CONSTRAINT "threads_moderatedById_fkey" FOREIGN KEY ("moderatedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "thread_replies" ADD CONSTRAINT "thread_replies_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "thread_replies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "thread_reply_likes" ADD CONSTRAINT "thread_reply_likes_replyId_fkey" FOREIGN KEY ("replyId") REFERENCES "thread_replies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "thread_reply_likes" ADD CONSTRAINT "thread_reply_likes_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "events" ADD CONSTRAINT "events_moderatedById_fkey" FOREIGN KEY ("moderatedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_comments" ADD CONSTRAINT "content_comments_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_comments" ADD CONSTRAINT "content_comments_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "content_comments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_comment_likes" ADD CONSTRAINT "content_comment_likes_commentId_fkey" FOREIGN KEY ("commentId") REFERENCES "content_comments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_comment_likes" ADD CONSTRAINT "content_comment_likes_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
