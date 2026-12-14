-- AlterTable
ALTER TABLE "AiSetting" ADD COLUMN "stepModels" JSONB;

-- CreateTable
CREATE TABLE "AiProvider" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "protocol" TEXT NOT NULL,
    "baseUrl" TEXT NOT NULL,
    "secret" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiProvider_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AiProvider_organizationId_idx" ON "AiProvider"("organizationId");

-- AddForeignKey
ALTER TABLE "AiProvider" ADD CONSTRAINT "AiProvider_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Only the server reads this table: no direct access through the public Supabase API.
ALTER TABLE "AiProvider" ENABLE ROW LEVEL SECURITY;
