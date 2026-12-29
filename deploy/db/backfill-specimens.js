/**
 * Idempotent backfill script: create Specimen rows for orders already in
 * SAMPLE_COLLECTED, IN_ANALYSIS, VERIFIED, APPROVED, or NOTIFIED status
 * that currently have zero Specimen records.
 *
 * Usage (from apps/api):
 *   node ../../deploy/db/backfill-specimens.js
 */
const { PrismaClient, SampleCondition, OrderStatus } = require('@prisma/client');

const prisma = new PrismaClient();

async function main() {
  const orders = await prisma.order.findMany({
    where: {
      status: {
        in: [
          OrderStatus.SAMPLE_COLLECTED,
          OrderStatus.IN_ANALYSIS,
          OrderStatus.VERIFIED,
          OrderStatus.APPROVED,
          OrderStatus.NOTIFIED,
        ],
      },
      specimens: { none: {} },
    },
    include: {
      orderDetails: {
        include: {
          test: { select: { code: true, sampleType: true } },
        },
      },
    },
    orderBy: { createdAt: 'asc' },
  });

  console.log(`[backfill-specimens] Found ${orders.length} order(s) without specimens.`);

  let createdSpecimens = 0;
  let updatedOrders = 0;
  let skippedOrders = 0;

  for (const order of orders) {
    const sampleTypes = [
      ...new Set(
        order.orderDetails
          .map((d) => (d.test && d.test.sampleType ? String(d.test.sampleType).trim() : ''))
          .filter(Boolean),
      ),
    ];

    if (sampleTypes.length === 0) {
      skippedOrders++;
      continue;
    }

    await prisma.$transaction(async (tx) => {
      let seq = 1;
      for (const sampleTypeCode of sampleTypes) {
        const barcode = `${order.orderNumber}-${sampleTypeCode}-${String(seq).padStart(2, '0')}`;
        const exists = await tx.specimen.findUnique({ where: { barcode } });
        if (!exists) {
          await tx.specimen.create({
            data: {
              orderId: order.id,
              sampleTypeCode,
              barcode,
              condition: SampleCondition.ACCEPTABLE,
              collectedAt: order.sampleCollectedAt || order.createdAt,
            },
          });
          createdSpecimens++;
        }
        seq++;
      }
    });
    updatedOrders++;
  }

  console.log(
    `[backfill-specimens] Done: updatedOrders=${updatedOrders}, createdSpecimens=${createdSpecimens}, skippedOrders(no sampleType)=${skippedOrders}`,
  );
}

main()
  .catch((err) => {
    console.error('[backfill-specimens] Fatal:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
