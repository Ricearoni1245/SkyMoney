-- Add overdue tracking fields to FixedPlan
ALTER TABLE "FixedPlan" ADD COLUMN "isOverdue" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "FixedPlan" ADD COLUMN "overdueAmount" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "FixedPlan" ADD COLUMN "overdueSince" TIMESTAMP(3);