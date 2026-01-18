-- AlterTable
ALTER TABLE "FixedPlan" ADD COLUMN     "autoPayEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "lastAutoPayment" TIMESTAMP(3),
ADD COLUMN     "maxRetryAttempts" INTEGER NOT NULL DEFAULT 3,
ADD COLUMN     "nextPaymentDate" TIMESTAMP(3),
ADD COLUMN     "paymentSchedule" JSONB;
