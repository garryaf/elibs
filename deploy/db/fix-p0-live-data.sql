-- ============================================================================
-- eLIS P0 Live Data Remediation (Audit 2026-12-28)
--
-- Covers:
--   1. TASK-P0-04: Fix string-concatenation backfill anomaly on LAB-20260709-0001
--      (HEM-002 35000 + HEM-001 35000 was stored as 3500035000 instead of 70000).
--
-- Note for TASK-P0-01 (RBAC colon permissions):
--   Run from apps/api on the live VPS:
--     npx tsc --project prisma/seeds/tsconfig.seed.json
--     node prisma/seeds/dist/permission-seed.js
-- ============================================================================

BEGIN;

-- Preview current state (read-only check)
SELECT id, "orderNumber", "totalAmount", "amountPaid"
FROM orders
WHERE id = '0f63c230-3e1a-425d-a6fb-8d76bc60780b';

SELECT id, "orderId", amount, "paymentMethod", notes
FROM payment_components
WHERE id = '61afb9ef-64b2-43db-8560-c0a37484a697';

-- Safe guarded update: only applies if exact anomalous value still present
UPDATE orders
SET "amountPaid" = 70000
WHERE id = '0f63c230-3e1a-425d-a6fb-8d76bc60780b'
  AND "totalAmount" = 70000
  AND "amountPaid" = 3500035000;

UPDATE payment_components
SET amount = 70000,
    notes = 'Backfill single payment (corrected from 3500035000 string-concat bug, Audit 2026-12-28)'
WHERE id = '61afb9ef-64b2-43db-8560-c0a37484a697'
  AND "orderId" = '0f63c230-3e1a-425d-a6fb-8d76bc60780b'
  AND amount = 3500035000;

-- Verify corrected state before COMMIT
SELECT id, "orderNumber", "totalAmount", "amountPaid"
FROM orders
WHERE id = '0f63c230-3e1a-425d-a6fb-8d76bc60780b';

SELECT id, "orderId", amount, "paymentMethod", notes
FROM payment_components
WHERE id = '61afb9ef-64b2-43db-8560-c0a37484a697';

COMMIT;
