import { Injectable, BadRequestException } from '@nestjs/common';
import {
  ClaimStatus,
  CoverageType,
  OrderPriority,
  OrderStatus,
  PaymentMethod,
  Prisma,
  VisitStatus,
} from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { BarcodeService } from '../../common/barcode/barcode.service';
import { PatientService } from '../patient/patient.service';
import { VisitService } from '../visit/visit.service';
import { OrderService } from './order.service';
import { McuBatchRegisterDto } from './dto/mcu-batch.dto';

export interface McuParticipantResult {
  row: number;
  nik: string;
  name: string;
  status: 'OK' | 'ERROR';
  mrn?: string;
  visitNumber?: string;
  orderNumber?: string;
  orderId?: string;
  error?: string;
}

@Injectable()
export class McuBatchService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly patientService: PatientService,
    private readonly visitService: VisitService,
    private readonly orderService: OrderService,
    private readonly barcodeService: BarcodeService,
  ) {}

  async registerBatch(dto: McuBatchRegisterDto, userId: string, ip?: string) {
    if (
      (!dto.panelIds || dto.panelIds.length === 0) &&
      (!dto.testIds || dto.testIds.length === 0)
    ) {
      throw new BadRequestException(
        'Minimal satu panel atau pemeriksaan harus dipilih',
      );
    }

    const results: McuParticipantResult[] = [];
    let succeeded = 0;
    let failed = 0;

    for (let idx = 0; idx < dto.participants.length; idx++) {
      const p = dto.participants[idx];
      const rowNum = idx + 1;

      try {
        // 1. Find existing patient by NIK or create new one
        let patient = await this.prisma.patient.findFirst({
          where: { nik: p.nik, deletedAt: null },
        });

        let patientId: string;
        let patientMrn: string;

        if (!patient) {
          const created = await this.patientService.register(
            {
              nik: p.nik,
              name: p.name,
              dateOfBirth: p.dateOfBirth,
              gender: p.gender,
              phone: p.phone || undefined,
              email: p.email || undefined,
              address: p.address || undefined,
              insuranceId: dto.insuranceId || undefined,
            },
            userId,
          );
          patientId = created.id;
          patientMrn = created.mrn;
        } else {
          patientId = patient.id;
          patientMrn = patient.mrn;
          if (dto.insuranceId) {
            await this.prisma.patientInsurance.upsert({
              where: {
                patientId_insuranceId: {
                  patientId,
                  insuranceId: dto.insuranceId,
                },
              },
              update: { isActive: true },
              create: {
                patientId,
                insuranceId: dto.insuranceId,
                priority: 1,
                isActive: true,
              },
            });
          }
        }

        // 2. Reuse active today visit if already registered today, otherwise create Visit
        const todayStart = new Date();
        todayStart.setHours(0, 0, 0, 0);
        const todayEnd = new Date();
        todayEnd.setHours(23, 59, 59, 999);

        let visit = await this.prisma.visit.findFirst({
          where: {
            patientId,
            registrationDate: { gte: todayStart, lte: todayEnd },
            status: { in: [VisitStatus.REGISTERED, VisitStatus.IN_PROGRESS] },
          },
          orderBy: { createdAt: 'desc' },
        });

        if (!visit) {
          const visitPaymentMethod =
            dto.paymentMethod === PaymentMethod.INSURANCE && !dto.insuranceId
              ? PaymentMethod.CORPORATE_DEFERRED
              : dto.paymentMethod;

          visit = await this.visitService.create(
            {
              patientId,
              paymentMethod: visitPaymentMethod,
              insuranceId: dto.insuranceId || undefined,
              encounterReason: dto.companyName
                ? `MCU Massal: ${dto.companyName}`
                : 'MCU Massal',
            },
            userId,
            ip,
          );
        }

        // 3. Create Order for the participant
        const noteParts = [
          dto.companyName ? `Perusahaan: ${dto.companyName}` : null,
          p.employeeId ? `NIK Karyawan: ${p.employeeId}` : null,
          p.department ? `Dept: ${p.department}` : null,
        ].filter(Boolean);

        const order = await this.orderService.create(
          {
            visitId: visit.id,
            patientId,
            insuranceId: dto.insuranceId || undefined,
            testIds: dto.testIds ?? [],
            panelIds: dto.panelIds ?? [],
            priority: dto.priority ?? OrderPriority.ROUTINE,
            notes: noteParts.length > 0 ? noteParts.join(' | ') : 'MCU Massal',
          },
          userId,
        );

        // Corporate / Insurance MCU orders bypass cashier payment and enter Lab Queue directly
        const effectivePaymentMethod = visit.paymentMethod;
        if (
          order.id &&
          order.orderNumber &&
          (effectivePaymentMethod === PaymentMethod.CORPORATE_DEFERRED ||
            (effectivePaymentMethod === PaymentMethod.INSURANCE && dto.insuranceId))
        ) {
          const barcode = await this.barcodeService.generate(
            order.id,
            order.orderNumber,
          );
          await this.prisma.order.update({
            where: { id: order.id },
            data: {
              status: OrderStatus.PAID,
              paymentMethod: effectivePaymentMethod,
              amountPaid: 0,
              paidAt: new Date(),
              paidBy: userId,
              insuranceId: dto.insuranceId || undefined,
              barcode: barcode.barcodeData,
              barcodeImage: barcode.barcodeImage,
              barcodeText: order.orderNumber,
            },
          });

          if (dto.insuranceId) {
            await this.prisma.orderInsurance.updateMany({
              where: {
                orderId: order.id,
                insuranceId: dto.insuranceId,
                coverageType: CoverageType.PRIMARY,
              },
              data: {
                claimStatus: ClaimStatus.APPROVED,
                approvedAt: new Date(),
                coveredAmount: order.totalAmount,
              },
            });
          }
        }

        succeeded++;
        results.push({
          row: rowNum,
          nik: p.nik,
          name: p.name,
          status: 'OK',
          mrn: patientMrn,
          visitNumber: visit.visitNumber,
          orderNumber: order.orderNumber,
          orderId: order.id,
        });
      } catch (err: any) {
        failed++;
        const msg =
          err?.response?.message || err?.message || 'Gagal mendaftarkan peserta';
        results.push({
          row: rowNum,
          nik: p.nik,
          name: p.name,
          status: 'ERROR',
          error: Array.isArray(msg) ? msg.join(', ') : String(msg),
        });
      }
    }

    return {
      total: dto.participants.length,
      succeeded,
      failed,
      results,
    };
  }

  async getCompanySummary(params: {
    companyName?: string;
    insuranceId?: string;
    dateFrom?: string;
    dateTo?: string;
  }) {
    const where: Prisma.OrderWhereInput = {
      status: { not: OrderStatus.CANCELLED },
    };

    if (params.dateFrom || params.dateTo) {
      where.createdAt = {};
      if (params.dateFrom) where.createdAt.gte = new Date(params.dateFrom);
      if (params.dateTo) {
        const end = new Date(params.dateTo);
        end.setHours(23, 59, 59, 999);
        where.createdAt.lte = end;
      }
    }

    if (params.insuranceId) {
      where.insuranceId = params.insuranceId;
    }

    if (params.companyName?.trim()) {
      where.notes = {
        contains: params.companyName.trim(),
        mode: 'insensitive',
      };
    } else if (!params.insuranceId) {
      where.OR = [
        { notes: { contains: 'MCU Massal', mode: 'insensitive' } },
        { notes: { contains: 'Perusahaan:', mode: 'insensitive' } },
      ];
    }

    const orders = await this.prisma.order.findMany({
      where,
      include: {
        patient: { select: { id: true, name: true, mrn: true } },
        insurance: { select: { id: true, name: true } },
        orderDetails: {
          include: { test: { select: { id: true, name: true, code: true } } },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 500,
    });

    const abnormalTestMap = new Map<
      string,
      { testName: string; total: number; abnormalCount: number; criticalCount: number }
    >();
    const deptMap = new Map<
      string,
      { department: string; total: number; fitCount: number; attentionCount: number }
    >();

    let completedOrders = 0;
    let fitCount = 0;
    let attentionCount = 0;

    const participants = orders.map((order) => {
      const notes = order.notes ?? '';
      const deptMatch = notes.match(/Dept:\s*([^|]+)/i);
      const empMatch = notes.match(/NIK Karyawan:\s*([^|]+)/i);
      const compMatch = notes.match(/Perusahaan:\s*([^|]+)/i);

      const department = deptMatch ? deptMatch[1].trim() : 'Umum';
      const employeeId = empMatch ? empMatch[1].trim() : null;
      const company =
        compMatch?.[1]?.trim() || order.insurance?.name || 'MCU Perusahaan';

      const isDone =
        order.status === OrderStatus.APPROVED ||
        order.status === OrderStatus.NOTIFIED;
      if (isDone) completedOrders++;

      const abnormalTests: string[] = [];
      let hasCritical = false;

      for (const detail of order.orderDetails) {
        const testName = detail.test?.name ?? 'Unknown';
        if (!abnormalTestMap.has(testName)) {
          abnormalTestMap.set(testName, {
            testName,
            total: 0,
            abnormalCount: 0,
            criticalCount: 0,
          });
        }
        const tStat = abnormalTestMap.get(testName)!;
        tStat.total += 1;

        if (detail.flag && detail.flag !== 'NORMAL') {
          abnormalTests.push(`${testName} (${detail.flag})`);
          tStat.abnormalCount += 1;
          if (detail.flag === 'CRITICAL') {
            tStat.criticalCount += 1;
            hasCritical = true;
          }
        }
      }

      const fitStatus: 'FIT' | 'PERLU_EVALUASI' | 'PROSES' = !isDone
        ? 'PROSES'
        : abnormalTests.length === 0
          ? 'FIT'
          : 'PERLU_EVALUASI';

      if (fitStatus === 'FIT') fitCount++;
      if (fitStatus === 'PERLU_EVALUASI') attentionCount++;

      if (!deptMap.has(department)) {
        deptMap.set(department, {
          department,
          total: 0,
          fitCount: 0,
          attentionCount: 0,
        });
      }
      const dStat = deptMap.get(department)!;
      dStat.total += 1;
      if (fitStatus === 'FIT') dStat.fitCount += 1;
      if (fitStatus === 'PERLU_EVALUASI') dStat.attentionCount += 1;

      return {
        orderId: order.id,
        orderNumber: order.orderNumber,
        mrn: order.patient.mrn,
        patientName: order.patient.name,
        company,
        department,
        employeeId,
        status: order.status,
        fitStatus,
        hasCritical,
        abnormalTests,
        createdAt: order.createdAt,
      };
    });

    const topAbnormalTests = Array.from(abnormalTestMap.values())
      .filter((t) => t.abnormalCount > 0)
      .sort((a, b) => b.abnormalCount - a.abnormalCount)
      .slice(0, 10)
      .map((t) => ({
        ...t,
        abnormalRate:
          t.total > 0 ? Math.round((t.abnormalCount / t.total) * 100) : 0,
      }));

    const departmentBreakdown = Array.from(deptMap.values()).sort(
      (a, b) => b.total - a.total,
    );

    return {
      summary: {
        totalParticipants: orders.length,
        completedOrders,
        inProgressOrders: orders.length - completedOrders,
        fitCount,
        attentionCount,
        fitRate:
          completedOrders > 0
            ? Math.round((fitCount / completedOrders) * 100)
            : 0,
      },
      topAbnormalTests,
      departmentBreakdown,
      participants,
    };
  }
}
