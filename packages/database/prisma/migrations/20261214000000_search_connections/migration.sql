-- CreateTable
CREATE TABLE "SearchConnection" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "siteUrl" TEXT NOT NULL,
    "credentials" TEXT NOT NULL,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SearchConnection_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "SearchConnection_organizationId_provider_key" ON "SearchConnection"("organizationId", "provider");

ALTER TABLE "SearchConnection" ADD CONSTRAINT "SearchConnection_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "SearchConnection" ENABLE ROW LEVEL SECURITY;
