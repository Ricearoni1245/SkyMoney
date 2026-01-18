-- AlterTable
ALTER TABLE "Transaction" ADD COLUMN     "isReconciled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "note" TEXT,
ADD COLUMN     "receiptUrl" TEXT;
