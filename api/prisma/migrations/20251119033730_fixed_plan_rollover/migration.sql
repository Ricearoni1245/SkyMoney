-- AlterTable
ALTER TABLE "FixedPlan" ADD COLUMN     "autoRollover" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "lastRollover" TIMESTAMP(3),
ADD COLUMN     "periodDays" INTEGER NOT NULL DEFAULT 30;
