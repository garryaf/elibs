import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { PaymentMethod, Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import {
  ReconcilePaymentsDto,
  ReconcileItemDto,
  ReconciliationStatus,
} from './dto/reconcile-payment.dto';

export interface ReconciliationResult {
  totalProcessed: number;
  matched: number;
  unmatched: number;
  pending: number;
  errors: { paymentComponentId: string; message: string }[];
}

@Injectable()
export class ReconciliationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async getReconciliationComponents(params: {
    dateFrom?: string;
    dateTo?: string;
    paymentMethod?: PaymentMethod;
    status?: string;
    search?: string;
    clinicId?: string;
  }) {
    const where: Prisma.PaymentComponentWhereInput = {};

    if (params.clinicId) {
      where.order = { clinicId: params.clinicId };
    }

    if (params.dateFrom || params.dateTo) {
      where.paidAt = {};
      if (params.dateFrom) {
        where.paidAt.gte = new Date(params.dateFrom);
      }
      if (params.dateTo) {
        const end = new Date(params.dateTo);
        end.setHours(23, 59, 59, 999);
        where.paidAt.lte = end;
      }
    }

    if (params.paymentMethod) {
      where.paymentMethod = params.paymentMethod;
    }

    if (params.status && params.status !== 'ALL') {
      if (params.status === 'UNRECONCILED') {
        where.reconciliationStatus = null;
      } else {
        where.reconciliationStatus = params.status;
      }
    }

    if (params.search) {
      const q = params.search.trim();
      where.OR = [
        { reference: { contains: q, mode: 'insensitive' } },
        { reconciliationRef: { contains: q, mode: 'insensitive' } },
        { order: { orderNumber: { contains: q, mode: 'insensitive' } } },
        { order: { patient: { name: { contains: q, mode: 'insensitive' } } } },
        { order: { patient: { mrn: { contains: q, mode: 'insensitive' } } } },
      ];
    }

    const components = await this.prisma.paymentComponent.findMany({
      where,
      include: {
        order: {
          select: {
            id: true,
            orderNumber: true,
            patient: {
              select: { id: true, name: true, mrn: true },
            },
          },
        },
        insurance: {
          select: { id: true, name: true },
        },
      },
      orderBy: { paidAt: 'desc' },
      take: 300,
    });

    const byMethod: Record<string, { count: number; amount: number }> = {};
    const byStatus = { MATCHED: 0, UNMATCHED: 0, PENDING: 0, UNRECONCILED: 0 };
    let totalAmount = 0;

    for (const c of components) {
      const amt = Number(c.amount);
      totalAmount += amt;
      if (!byMethod[c.paymentMethod]) {
        byMethod[c.paymentMethod] = { count: 0, amount: 0 };
      }
      byMethod[c.paymentMethod].count += 1;
      byMethod[c.paymentMethod].amount += amt;

      if (c.reconciliationStatus === 'MATCHED') byStatus.MATCHED += 1;
      else if (c.reconciliationStatus === 'UNMATCHED') byStatus.UNMATCHED += 1;
      else if (c.reconciliationStatus === 'PENDING') byStatus.PENDING += 1;
      else byStatus.UNRECONCILED += 1;
    }

    return {
      items: components,
      summary: {
        totalCount: components.length,
        totalAmount,
        byMethod,
        byStatus,
      },
    };
  }

  async reconcilePayments(
    dto: ReconcilePaymentsDto,
    userId: string,
  ): Promise<ReconciliationResult> {
    const result: ReconciliationResult = {
      totalProcessed: dto.items.length,
      matched: 0,
      unmatched: 0,
      pending: 0,
      errors: [],
    };

    // Validate all payment component IDs exist upfront
    const ids = dto.items.map((item) => item.paymentComponentId);
    const existingComponents = await this.prisma.paymentComponent.findMany({
      where: { id: { in: ids } },
      select: { id: true },
    });

    const existingIds = new Set(existingComponents.map((c) => c.id));
    const validItems: ReconcileItemDto[] = [];

    for (const item of dto.items) {
      if (!existingIds.has(item.paymentComponentId)) {
        result.errors.push({
          paymentComponentId: item.paymentComponentId,
          message: 'Payment component not found',
        });
      } else {
        validItems.push(item);
      }
    }

    if (validItems.length === 0 && result.errors.length > 0) {
      throw new BadRequestException({
        errorCode: 'ERR_RECONCILIATION_FAILED',
        message: 'No valid payment components found for reconciliation',
        details: { errors: result.errors },
      });
    }

    // Process valid items in a single transaction
    await this.prisma.$transaction(async (tx) => {
      for (const item of validItems) {
        const reconciledAt =
          item.reconciliationStatus === ReconciliationStatus.MATCHED
            ? new Date()
            : null;

        await tx.paymentComponent.update({
          where: { id: item.paymentComponentId },
          data: {
            reconciliationStatus: item.reconciliationStatus,
            reconciledAt,
            reconciliationRef: item.reconciliationRef || null,
          },
        });

        // Track counts
        switch (item.reconciliationStatus) {
          case ReconciliationStatus.MATCHED:
            result.matched++;
            break;
          case ReconciliationStatus.UNMATCHED:
            result.unmatched++;
            break;
          case ReconciliationStatus.PENDING:
            result.pending++;
            break;
        }
      }
    });

    // Audit log the batch reconciliation
    await this.auditService.log(
      userId,
      'PAYMENT_RECONCILIATION',
      'PaymentComponent',
      'batch',
      null,
      {
        totalProcessed: result.totalProcessed,
        matched: result.matched,
        unmatched: result.unmatched,
        pending: result.pending,
        errors: result.errors.length,
        componentIds: validItems.map((i) => i.paymentComponentId),
      },
      null,
    );

    return result;
  }
}
