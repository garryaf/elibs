import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { createHmac } from 'crypto';
import * as bwipjs from 'bwip-js';
import { PrismaService } from '../../common/prisma/prisma.service';
import {
  PdfGeneratorService,
  OrderWithDetails,
} from '../notification/pdf-generator.service';

export interface PortalReportResult {
  orderNumber: string;
  patientName: string;
  clinicName: string | null;
  doctorName: string | null;
  orderDate: Date;
  approvedAt: Date | null;
  reportVersion: number;
  priority: string | null;
  results: {
    testName: string;
    resultValue: string | null;
    flag: string | null;
    unit: string | null;
    referenceRange: string | null;
  }[];
  addendums: {
    version: number;
    content: string;
    createdAt: Date;
  }[];
}

@Injectable()
export class PortalService {
  private readonly logger = new Logger(PortalService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly pdfGeneratorService: PdfGeneratorService,
  ) {}

  /**
   * Retrieve report data by portal token (notification log UUID).
   * The token IS the authentication — no JWT required.
   */
  async getReportByToken(token: string): Promise<PortalReportResult> {
    const order = await this.findOrderByToken(token);

    return {
      orderNumber: order.orderNumber,
      patientName: order.patient.name,
      clinicName: order.clinic?.name ?? null,
      doctorName: order.doctor?.name ?? null,
      orderDate: order.createdAt,
      approvedAt: order.approvedAt,
      reportVersion: order.reportVersion ?? 1,
      priority: order.priority ?? null,
      results: order.orderDetails.map((detail) => ({
        testName: detail.test.name,
        resultValue: detail.resultValue ?? null,
        flag: detail.flag ?? null,
        unit: detail.test.unit ?? null,
        referenceRange: this.formatReferenceRange(detail.test.referenceValues),
      })),
      addendums: (order.addendums ?? []).map((a) => ({
        version: a.version,
        content: a.content,
        createdAt: a.createdAt,
      })),
    };
  }

  /**
   * Generate or retrieve PDF report buffer by portal token.
   */
  async getReportPdfByToken(
    token: string,
  ): Promise<{ buffer: Buffer; orderNumber: string }> {
    const order = await this.findOrderByToken(token);
    const buffer = await this.pdfGeneratorService.generateReport(order);
    return { buffer, orderNumber: order.orderNumber };
  }

  /**
   * Look up order by notification log token.
   * The notification log ID serves as the portal access token.
   */
  private async findOrderByToken(token: string) {
    // Look up the notification log by its UUID (the token)
    const notificationLog = await this.prisma.notificationLog.findUnique({
      where: { id: token },
      select: { orderId: true, status: true },
    });

    if (!notificationLog) {
      this.logger.warn(`Portal access attempted with invalid token: ${token}`);
      throw new NotFoundException(
        'Laporan tidak ditemukan atau token tidak valid',
      );
    }

    // Fetch the full order with all relations needed for report generation
    const order = await this.prisma.order.findUnique({
      where: { id: notificationLog.orderId },
      include: {
        patient: true,
        clinic: true,
        doctor: true,
        orderDetails: {
          include: {
            test: {
              include: {
                referenceValues: true,
              },
            },
          },
        },
        addendums: {
          orderBy: { version: 'asc' },
        },
      },
    });

    if (!order) {
      throw new NotFoundException('Order tidak ditemukan');
    }

    // BP-1: Guard — only allow portal access for APPROVED/NOTIFIED orders
    if (order.status !== 'APPROVED' && order.status !== 'NOTIFIED') {
      this.logger.warn(
        `Portal access blocked for order ${order.orderNumber} — status: ${order.status}`,
      );
      throw new BadRequestException(
        'Laporan belum tersedia. Hasil pemeriksaan masih dalam proses validasi oleh dokter.',
      );
    }

    return order;
  }

  private formatReferenceRange(referenceValues: any[]): string | null {
    if (!referenceValues || referenceValues.length === 0) return null;
    const ref = referenceValues[0];
    const min = Number(ref.minRef);
    const max = Number(ref.maxRef);
    return `${min} - ${max}`;
  }

  computeVerificationSig(
    orderId: string,
    orderNumber: string,
    approvedAt: Date | null,
  ): string {
    const secret = process.env.JWT_SECRET || 'elis-verify-secret';
    return createHmac('sha256', secret)
      .update(`${orderId}|${orderNumber}|${approvedAt?.toISOString() ?? ''}`)
      .digest('hex')
      .slice(0, 16)
      .toUpperCase();
  }

  private maskName(name: string): string {
    return name
      .split(/\s+/)
      .filter(Boolean)
      .map((part) =>
        part.length <= 1 ? part : `${part[0]}${'*'.repeat(Math.min(part.length - 1, 4))}`,
      )
      .join(' ');
  }

  async verifyOrderAuthenticity(orderNumber: string, sig?: string) {
    const order = await this.prisma.order.findFirst({
      where: { orderNumber },
      include: {
        patient: { select: { name: true } },
        clinic: { select: { name: true } },
        doctor: { select: { name: true } },
        orderDetails: { select: { id: true } },
      },
    });

    if (!order || (order.status !== 'APPROVED' && order.status !== 'NOTIFIED')) {
      return {
        valid: false,
        reason: 'Laporan tidak ditemukan atau belum divalidasi oleh dokter.',
        orderNumber,
      };
    }

    const expectedSig = this.computeVerificationSig(
      order.id,
      order.orderNumber,
      order.approvedAt,
    );

    if (sig && sig.toUpperCase() !== expectedSig) {
      return {
        valid: false,
        reason: 'Tanda tangan digital QR tidak cocok atau dokumen telah dimodifikasi.',
        orderNumber,
      };
    }

    let approverName = order.doctor?.name ?? null;
    if (order.approvedBy) {
      const approver = await this.prisma.user.findUnique({
        where: { id: order.approvedBy },
        select: { name: true },
      });
      if (approver?.name) approverName = approver.name;
    }

    return {
      valid: true,
      orderNumber: order.orderNumber,
      patientInitials: this.maskName(order.patient.name),
      clinicName: order.clinic?.name ?? 'eLIS Laboratorium Klinik',
      approvedBy: approverName,
      approvedAt: order.approvedAt,
      reportVersion: order.reportVersion ?? 1,
      testCount: order.orderDetails.length,
      signatureCode: expectedSig,
    };
  }

  async generateVerificationQrPng(orderNumber: string): Promise<Buffer> {
    const order = await this.prisma.order.findFirst({
      where: { orderNumber },
      select: { id: true, orderNumber: true, approvedAt: true, status: true },
    });

    if (!order) {
      throw new NotFoundException('Order tidak ditemukan');
    }

    const sig = this.computeVerificationSig(
      order.id,
      order.orderNumber,
      order.approvedAt,
    );
    const frontendBase = (process.env.FRONTEND_URL || 'http://localhost:3000').replace(
      /\/$/,
      '',
    );
    const verifyUrl = `${frontendBase}/verify/${encodeURIComponent(order.orderNumber)}?sig=${sig}`;

    return bwipjs.toBuffer({
      bcid: 'qrcode',
      text: verifyUrl,
      scale: 3,
      includetext: false,
    });
  }
}
