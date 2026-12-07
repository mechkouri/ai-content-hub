-- AlterTable
ALTER TABLE "ContentPiece" ADD COLUMN "shareToken" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "ContentPiece_shareToken_key" ON "ContentPiece"("shareToken");
