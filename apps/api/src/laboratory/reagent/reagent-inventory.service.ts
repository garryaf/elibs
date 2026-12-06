import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';

@Injectable()
export class ReagentInventoryService {
  private readonly logger = new Logger(ReagentInventoryService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async getInventoryOverview() {
    const reagents = await this.prisma.reagent.findMany({
      where: { deletedAt: null },
      include: {
        equipment: { select: { id: true, name: true, code: true } },
        reagentTestMappings: {
          include: {
            test: { select: { id: true, code: true, name: true } },
          },
        },
      },
      orderBy: [{ quantity: 'asc' }, { expiryDate: 'asc' }],
    });

    const now = Date.now();
    const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;

    let lowStockCount = 0;
    let expiringSoonCount = 0;
    let expiredCount = 0;

    const items = reagents.map((r) => {
      let expiryStatus: 'EXPIRED' | 'EXPIRING_SOON' | 'OK' | 'NO_EXPIRY' = 'NO_EXPIRY';
      let daysToExpiry: number | null = null;

      if (r.expiryDate) {
        const diff = new Date(r.expiryDate).getTime() - now;
        daysToExpiry = Math.ceil(diff / (24 * 60 * 60 * 1000));
        if (diff <= 0) {
          expiryStatus = 'EXPIRED';
          expiredCount++;
        } else if (diff <= thirtyDaysMs) {
          expiryStatus = 'EXPIRING_SOON';
          expiringSoonCount++;
        } else {
          expiryStatus = 'OK';
        }
      }

      const lowStock = r.quantity <= 10;
      if (lowStock) lowStockCount++;

      return {
        ...r,
        lowStock,
        expiryStatus,
        daysToExpiry,
      };
    });

    return {
      summary: {
        totalReagents: items.length,
        lowStockCount,
        expiringSoonCount,
        expiredCount,
      },
      items,
    };
  }

  async adjustStock(
    reagentId: string,
    delta: number,
    reason: string,
    userId: string,
    lotNumber?: string,
    expiryDate?: string,
  ) {
    const existing = await this.prisma.reagent.findFirst({
      where: { id: reagentId, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundException('Reagen tidak ditemukan');
    }

    const nextQty = Math.max(0, existing.quantity + delta);

    const updated = await this.prisma.reagent.update({
      where: { id: reagentId },
      data: {
        quantity: nextQty,
        ...(lotNumber !== undefined ? { lotNumber: lotNumber || null } : {}),
        ...(expiryDate !== undefined
          ? { expiryDate: expiryDate ? new Date(expiryDate) : null }
          : {}),
      },
    });

    await this.auditService.log(
      userId,
      'REAGENT_STOCK_ADJUST',
      'Reagent',
      reagentId,
      { quantity: existing.quantity, lotNumber: existing.lotNumber },
      { quantity: nextQty, delta, reason, lotNumber: updated.lotNumber },
    );

    return updated;
  }

  /**
   * Auto-deduct mapped reagents when a test result is entered/ingested.
   * Non-blocking: clamps at 0 and logs warning if stock is depleted.
   */
  async deductForTest(testId: string, tx?: any): Promise<void> {
    const db = tx || this.prisma;
    const mappings = await db.reagentTestMapping.findMany({
      where: { testId },
      include: { reagent: true },
    });

    for (const m of mappings) {
      if (!m.reagent || m.reagent.deletedAt || !m.reagent.isActive) continue;
      const usage = Math.max(1, Math.ceil(Number(m.usagePerTest ?? 1)));
      const nextQty = Math.max(0, m.reagent.quantity - usage);

      await db.reagent.update({
        where: { id: m.reagentId },
        data: { quantity: nextQty },
      });

      if (nextQty <= 10) {
        this.logger.warn(
          `Stok reagen menipis: ${m.reagent.name} (${m.reagent.code}) sisa ${nextQty}`,
        );
      }
    }
  }
}
