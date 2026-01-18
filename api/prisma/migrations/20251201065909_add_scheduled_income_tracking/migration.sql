-- AlterTable
ALTER TABLE "IncomeEvent" ADD COLUMN     "isScheduledIncome" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "pendingScheduledIncome" BOOLEAN NOT NULL DEFAULT false;
