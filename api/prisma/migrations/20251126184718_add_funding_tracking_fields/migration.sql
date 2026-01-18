-- AlterTable
ALTER TABLE "FixedPlan" ADD COLUMN     "lastFundedPayPeriod" TIMESTAMP(3),
ADD COLUMN     "needsFundingThisPeriod" BOOLEAN NOT NULL DEFAULT true;
