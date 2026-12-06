import {
  Injectable,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { OrderPriority, OrderStatus, PaymentMethod, Role, VisitStatus } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { PatientService } from '../patient/patient.service';
import { VisitService } from '../visit/visit.service';
import { OrderService } from './order.service';
import { PartnerReferralDto } from './dto/partner-referral.dto';

@Injectable()
export class PartnerService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly patientService: PatientService,
    private readonly visitService: VisitService,
    private readonly orderService: OrderService,
  ) {}

  private async resolveClinicId(
    user: { role: Role; clinicId?: string | null },
    requestedClinicId?: string,
  ): Promise<string> {
    if (user.role === Role.KLINIK_PARTNER) {
      if (!user.clinicId) {
        throw new ForbiddenException(
          'Akun KLINIK_PARTNER belum terhubung ke klinik manapun.',
        );
      }
      return user.clinicId;
    }

    if (requestedClinicId) return requestedClinicId;
    if (user.clinicId) return user.clinicId;

    const firstClinic = await this.prisma.clinic.findFirst({
      where: { deletedAt: null, isActive: true },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    if (!firstClinic) {
      throw new BadRequestException('Belum ada klinik aktif terdaftar.');
    }
    return firstClinic.id;
  }

  async getDashboard(
    user: { role: Role; clinicId?: string | null },
    requestedClinicId?: string,
  ) {
    const clinicId = await this.resolveClinicId(user, requestedClinicId);

    const [clinic, orders, clinicsList] = await Promise.all([
      this.prisma.clinic.findUnique({
        where: { id: clinicId },
        select: { id: true, code: true, name: true, phone: true, address: true },
      }),
      this.prisma.order.findMany({
        where: { clinicId },
        include: {
          patient: { select: { id: true, name: true, mrn: true, nik: true } },
          specimens: {
            select: { id: true, barcode: true, sampleTypeCode: true, condition: true },
          },
          orderDetails: {
            include: { test: { select: { id: true, code: true, name: true } } },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
      user.role === Role.KLINIK_PARTNER
        ? Promise.resolve([])
        : this.prisma.clinic.findMany({
            where: { deletedAt: null, isActive: true },
            select: { id: true, code: true, name: true },
            orderBy: { name: 'asc' },
          }),
    ]);

    let inProcessCount = 0;
    let approvedCount = 0;
    let pendingPaymentTotal = 0;

    for (const o of orders) {
      if (
        o.status === OrderStatus.APPROVED ||
        o.status === OrderStatus.NOTIFIED
      ) {
        approvedCount++;
      } else if (o.status !== OrderStatus.CANCELLED) {
        inProcessCount++;
      }
      if (o.status !== OrderStatus.CANCELLED) {
        const balance = Number(o.totalAmount) - Number(o.amountPaid ?? 0);
        if (balance > 0) pendingPaymentTotal += balance;
      }
    }

    return {
      clinic,
      clinics: clinicsList,
      stats: {
        totalOrders: orders.length,
        inProcessCount,
        approvedCount,
        pendingPaymentTotal,
      },
      orders,
    };
  }

  async createReferralOrder(
    dto: PartnerReferralDto,
    user: { id: string; role: Role; clinicId?: string | null },
    ip?: string,
  ) {
    if (
      (!dto.panelIds || dto.panelIds.length === 0) &&
      (!dto.testIds || dto.testIds.length === 0)
    ) {
      throw new BadRequestException(
        'Minimal pilih satu panel atau pemeriksaan rujukan.',
      );
    }

    const clinicId = await this.resolveClinicId(user, dto.clinicId);

    // 1. Find or register patient by NIK
    const existingPatient = await this.prisma.patient.findFirst({
      where: { nik: dto.nik, deletedAt: null },
    });

    let patientId: string;
    let patientMrn: string;
    if (!existingPatient) {
      const created = await this.patientService.register(
        {
          nik: dto.nik,
          name: dto.name,
          dateOfBirth: dto.dateOfBirth,
          gender: dto.gender,
          phone: dto.phone || undefined,
        },
        user.id,
      );
      patientId = created.id;
      patientMrn = created.mrn;
    } else {
      patientId = existingPatient.id;
      patientMrn = existingPatient.mrn;
    }

    // 2. Find or create today's Visit scoped to clinicId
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
      visit = await this.visitService.create(
        {
          patientId,
          clinicId,
          paymentMethod: dto.paymentMethod ?? PaymentMethod.CORPORATE_DEFERRED,
          encounterReason: 'Rujukan Klinik Partner',
        },
        user.id,
        ip,
      );
    }

    // 3. Create Order scoped to clinicId
    const order = await this.orderService.create(
      {
        visitId: visit.id,
        patientId,
        clinicId,
        testIds: dto.testIds ?? [],
        panelIds: dto.panelIds ?? [],
        priority: dto.priority ?? OrderPriority.ROUTINE,
        notes: dto.notes?.trim() || 'Rujukan Klinik Partner',
      },
      user.id,
    );

    return {
      orderId: order.id,
      orderNumber: order.orderNumber,
      visitNumber: visit.visitNumber,
      mrn: patientMrn,
      status: order.status,
      totalAmount: order.totalAmount,
      barcodeUrl: `/api/v1/orders/${order.id}/barcode.png`,
    };
  }
}
