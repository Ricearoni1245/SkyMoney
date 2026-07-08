-- Add source enum and column to Allocation
CREATE TYPE "AllocationSource" AS ENUM ('income', 'available');

ALTER TABLE "Allocation"
  ADD COLUMN "source" "AllocationSource" NOT NULL DEFAULT 'income';

-- Backfill: treat existing rows without incomeId (fixed/manual) as available
UPDATE "Allocation"
SET "source" = 'available'
WHERE "incomeId" IS NULL;

-- Optional: ensure default is set (already handled above)
ALTER TABLE "Allocation"
  ALTER COLUMN "source" SET DEFAULT 'income';
