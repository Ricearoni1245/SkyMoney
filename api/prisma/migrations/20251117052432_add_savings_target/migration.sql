-- AlterTable
ALTER TABLE "User" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "VariableCategory" ADD COLUMN     "savingsTargetCents" BIGINT;
