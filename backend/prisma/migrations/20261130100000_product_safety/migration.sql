ALTER TABLE "Product" ADD COLUMN "safetyWarnings" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Product" ADD COLUMN "safetyNote" TEXT;
