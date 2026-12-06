-- AlterTable: test_masters
ALTER TABLE "test_masters" ADD COLUMN IF NOT EXISTS "loincCode" VARCHAR(20);
ALTER TABLE "test_masters" ADD COLUMN IF NOT EXISTS "loincDisplay" VARCHAR(255);
ALTER TABLE "test_masters" ADD COLUMN IF NOT EXISTS "ucumUnit" VARCHAR(50);

-- AlterTable: doctors
ALTER TABLE "doctors" ADD COLUMN IF NOT EXISTS "satusehatIhsNumber" VARCHAR(50);

-- AlterTable: clinics
ALTER TABLE "clinics" ADD COLUMN IF NOT EXISTS "satusehatOrgId" VARCHAR(100);
ALTER TABLE "clinics" ADD COLUMN IF NOT EXISTS "satusehatClientId" VARCHAR(255);
ALTER TABLE "clinics" ADD COLUMN IF NOT EXISTS "satusehatClientSecret" VARCHAR(255);
ALTER TABLE "clinics" ADD COLUMN IF NOT EXISTS "satusehatEnv" VARCHAR(20) DEFAULT 'SANDBOX';

-- AlterTable: patients
ALTER TABLE "patients" ADD COLUMN IF NOT EXISTS "satusehatIhsNumber" VARCHAR(50);

-- AlterTable: orders
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "satusehatDiagnosticReportId" VARCHAR(100);
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "satusehatSyncStatus" VARCHAR(20);
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "satusehatSyncedAt" TIMESTAMP(3);
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "satusehatLastError" TEXT;

-- AlterTable: order_details
ALTER TABLE "order_details" ADD COLUMN IF NOT EXISTS "satusehatServiceRequestId" VARCHAR(100);
ALTER TABLE "order_details" ADD COLUMN IF NOT EXISTS "satusehatObservationId" VARCHAR(100);

-- AlterTable: visits
ALTER TABLE "visits" ADD COLUMN IF NOT EXISTS "satusehatEncounterId" VARCHAR(100);

-- AlterTable: specimens
ALTER TABLE "specimens" ADD COLUMN IF NOT EXISTS "satusehatSpecimenId" VARCHAR(100);
