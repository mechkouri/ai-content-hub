-- CreateTable
CREATE TABLE "ArticlePlan" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "sourceId" UUID NOT NULL,
    "language" TEXT NOT NULL,
    "items" JSONB NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "nextRunAt" TIMESTAMP(3) NOT NULL,
    "lastError" TEXT,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ArticlePlan_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ArticlePlan_organizationId_key" ON "ArticlePlan"("organizationId");
CREATE INDEX "ArticlePlan_enabled_nextRunAt_idx" ON "ArticlePlan"("enabled", "nextRunAt");

ALTER TABLE "ArticlePlan" ADD CONSTRAINT "ArticlePlan_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ArticlePlan" ADD CONSTRAINT "ArticlePlan_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "Source"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ArticlePlan" ENABLE ROW LEVEL SECURITY;
