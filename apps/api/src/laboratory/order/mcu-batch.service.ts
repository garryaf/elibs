import { Injectable, BadRequestException } from '@nestjs/common';
import { OrderPriority, PaymentMethod, VisitStatus } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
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
}
