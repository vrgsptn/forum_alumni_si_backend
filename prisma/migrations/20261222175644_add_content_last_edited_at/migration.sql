-- AlterTable
ALTER TABLE "events" ADD COLUMN     "lastEditedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "job_postings" ADD COLUMN     "lastEditedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "threads" ADD COLUMN     "lastEditedAt" TIMESTAMP(3);
