-- CreateTable
CREATE TABLE "SeoSaved" (
    "organizationId" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SeoSaved_pkey" PRIMARY KEY ("organizationId","key")
);

ALTER TABLE "SeoSaved" ADD CONSTRAINT "SeoSaved_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "SeoSaved" ENABLE ROW LEVEL SECURITY;
