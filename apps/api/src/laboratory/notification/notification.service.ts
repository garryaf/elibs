import { Injectable, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import {
  NotificationType,
  NotificationStatus,
  OrderStatus,
} from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { PdfGeneratorService, OrderWithDetails } from './pdf-generator.service';
import { WhatsAppService } from './whatsapp.service';
import { OrderStateMachineService } from '../lab-workflow/order-state-machine.service';

@Injectable()
export class NotificationService {
  private readonly logger = new Logger(NotificationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly pdfGeneratorService: PdfGeneratorService,
    private readonly whatsAppService: WhatsAppService,
    private readonly orderStateMachine: OrderStateMachineService,
    @InjectQueue('lab-pdf-generation')
    private readonly pdfQueue: Queue,
    @InjectQueue('lab-email-delivery')
    private readonly emailQueue: Queue,
    @InjectQueue('lab-whatsapp-delivery')
    private readonly whatsAppQueue: Queue,
  ) {}

  /**
   * Generic method to enqueue a notification for an order.
   * Used by external modules (e.g., InsuranceRejectionService) to trigger
   * ad-hoc notifications without the full PDF workflow.
   */
  async queueNotification(
    orderId: string,
    type: NotificationType,
    recipient: string,
    metadata?: { subject?: string; message?: string },
  ): Promise<void> {
    const log = await this.prisma.notificationLog.create({
      data: {
        orderId,
        type,
        recipient,
        status: NotificationStatus.PENDING,
      },
    });

    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: { orderNumber: true },
    });

    if (!order) {
      this.logger.warn(`Order ${orderId} not found for queued notification`);
      return;
    }

    if (type === NotificationType.EMAIL) {
      await this.emailQueue.add(
        'send-email',
        {
          notificationLogId: log.id,
          orderId,
          orderNumber: order.orderNumber,
          email: recipient,
          pdfBase64: '', // No PDF attachment for ad-hoc notifications
          subject: metadata?.subject,
          message: metadata?.message,
        },
        { attempts: 3, backoff: { type: 'exponential', delay: 2000 } },
      );
    } else if (type === NotificationType.WHATSAPP) {
      await this.whatsAppQueue.add(
        'send-whatsapp',
        {
          notificationLogId: log.id,
          orderId,
          orderNumber: order.orderNumber,
          phone: recipient,
          pdfBase64: '', // No PDF attachment for ad-hoc notifications
          message: metadata?.message,
        },
        { attempts: 3, backoff: { type: 'exponential', delay: 5000 } },
      );
    }

    this.logger.log(
      `Queued ${type} notification for order ${order.orderNumber} to ${recipient}`,
    );
  }

  /**
   * Triggered after an order reaches APPROVED status.
   * Checks consent, generates PDF, and enqueues delivery jobs.
   */
  async triggerNotifications(orderId: string): Promise<void> {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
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
      this.logger.warn(`Order ${orderId} not found, skipping notifications`);
      return;
    }

    // Generate PDF report (needed for both patient and doctor notifications)
    const pdfBuffer = await this.pdfGeneratorService.generateReport(order);

    // --- Patient notifications (subject to consent and contact info) ---
    const patientConsented = !!order.patient.consentDigitalNotification;
    if (!patientConsented) {
      this.logger.log(
        `Patient ${order.patient.mrn} has not consented to digital notifications. Skipping patient notifications.`,
      );
    } else {
      const emailPref = await this.prisma.systemSetting.findUnique({
        where: { key: 'notification.emailOnResultReady' },
      });
      const emailOnResultReady = emailPref?.value !== 'false';
      const hasEmail = !!order.patient.email && emailOnResultReady;
      const hasValidPhone = this.whatsAppService.isValidPhone(
        order.patient.phone,
      );

      if (!hasEmail && !hasValidPhone) {
        this.logger.log(
          `Patient ${order.patient.mrn} has no valid email or phone. Skipping patient notifications.`,
        );
      } else {
        // Enqueue email delivery
        if (hasEmail) {
          const emailLog = await this.prisma.notificationLog.create({
            data: {
              orderId: order.id,
              type: NotificationType.EMAIL,
              recipient: order.patient.email!,
              status: NotificationStatus.PENDING,
            },
          });

          await this.emailQueue.add(
            'send-email',
            {
              notificationLogId: emailLog.id,
              orderId: order.id,
              orderNumber: order.orderNumber,
              email: order.patient.email,
              pdfBase64: pdfBuffer.toString('base64'),
            },
            {
              attempts: 3,
              backoff: {
                type: 'exponential',
                delay: 2000,
              },
            },
          );

          this.logger.log(
            `Enqueued email notification for order ${order.orderNumber} to ${order.patient.email}`,
          );
        }

        // Enqueue WhatsApp delivery
        if (hasValidPhone) {
          const whatsappLog = await this.prisma.notificationLog.create({
            data: {
              orderId: order.id,
              type: NotificationType.WHATSAPP,
              recipient: order.patient.phone!,
              status: NotificationStatus.PENDING,
            },
          });

          await this.whatsAppQueue.add(
            'send-whatsapp',
            {
              notificationLogId: whatsappLog.id,
              orderId: order.id,
              orderNumber: order.orderNumber,
              phone: order.patient.phone,
              pdfBase64: pdfBuffer.toString('base64'),
            },
            {
              attempts: 3,
              backoff: {
                type: 'exponential',
                delay: 5000,
              },
            },
          );

          this.logger.log(
            `Enqueued WhatsApp notification for order ${order.orderNumber} to ${order.patient.phone}`,
          );
        }
      }
    }

    // --- Referring doctor email notification (independent of patient consent) ---
    const hasDoctorEmail = !!order.doctor?.email;
    if (hasDoctorEmail) {
      const doctorEmailLog = await this.prisma.notificationLog.create({
        data: {
          orderId: order.id,
          type: NotificationType.EMAIL,
          recipient: order.doctor!.email!,
          status: NotificationStatus.PENDING,
        },
      });

      await this.emailQueue.add(
        'send-email',
        {
          notificationLogId: doctorEmailLog.id,
          orderId: order.id,
          orderNumber: order.orderNumber,
          email: order.doctor!.email!,
          pdfBase64: pdfBuffer.toString('base64'),
          recipientType: 'doctor_referral' as const,
          patientName: order.patient.name,
          doctorName: order.doctor!.name,
        },
        {
          attempts: 3,
          backoff: {
            type: 'exponential',
            delay: 2000,
          },
        },
      );

      this.logger.log(
        `Enqueued referring doctor email notification for order ${order.orderNumber} to ${order.doctor!.email}`,
      );
    }
  }

  /**
   * Called after a notification is successfully sent.
   * Checks if all notifications for the order are complete, and if so,
   * transitions the order from APPROVED to NOTIFIED.
   */
  async checkAndTransitionToNotified(orderId: string): Promise<void> {
    const notifications = await this.prisma.notificationLog.findMany({
      where: { orderId },
    });

    if (notifications.length === 0) return;

    const allCompleted = notifications.every(
      (n) =>
        n.status === NotificationStatus.SENT ||
        n.status === NotificationStatus.FAILED,
    );

    if (!allCompleted) return;

    const hasSent = notifications.some(
      (n) => n.status === NotificationStatus.SENT,
    );

    if (hasSent) {
      const order = await this.prisma.order.findUnique({
        where: { id: orderId },
      });

      if (order && order.status === OrderStatus.APPROVED) {
        try {
          await this.orderStateMachine.transition(
            orderId,
            OrderStatus.NOTIFIED,
            { userId: 'system' },
          );
          this.logger.log(
            `Order ${orderId} transitioned to NOTIFIED after all notifications sent`,
          );

          // Evaluate if the visit should be marked as COMPLETED
          // A visit is complete when ALL its orders are in terminal state (NOTIFIED/CANCELLED)
          if (order.visitId) {
            await this.evaluateVisitCompletion(order.visitId);
          }
        } catch (error) {
          this.logger.error(
            `Failed to transition order ${orderId} to NOTIFIED: ${error}`,
          );
        }
      }
    }
  }

  /**
   * Evaluate if a visit should transition to COMPLETED.
   * Called after an order reaches a terminal state (APPROVED, NOTIFIED, or CANCELLED).
   * APPROVED is included because notifications may be skipped (no patient consent).
   */
  private async evaluateVisitCompletion(visitId: string): Promise<void> {
    try {
      const visit = await this.prisma.visit.findUnique({
        where: { id: visitId },
        select: { id: true, status: true },
      });

      if (!visit || visit.status !== 'IN_PROGRESS') return;

      const orders = await this.prisma.order.findMany({
        where: { visitId },
        select: { status: true },
      });

      if (orders.length === 0) return;

      // Terminal states: APPROVED (results finalized), NOTIFIED (results sent), CANCELLED
      const allTerminal = orders.every(
        (o) =>
          o.status === OrderStatus.APPROVED ||
          o.status === OrderStatus.NOTIFIED ||
          o.status === OrderStatus.CANCELLED,
      );

      if (allTerminal) {
        await this.prisma.visit.update({
          where: { id: visitId },
          data: { status: 'COMPLETED' },
        });
        this.logger.log(
          `Visit ${visitId} auto-transitioned to COMPLETED (all orders terminal)`,
        );
      }
    } catch (error) {
      this.logger.warn(
        `Failed to evaluate visit completion for ${visitId}: ${error}`,
      );
    }
  }

  /**
   * Manually retry a failed notification delivery.
   */
  async retryNotification(notificationId: string): Promise<void> {
    const log = await this.prisma.notificationLog.findUnique({
      where: { id: notificationId },
      include: {
        order: {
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
        },
      },
    });

    if (!log) {
      throw new Error(`Notification log ${notificationId} not found`);
    }

    // Reset status to PENDING
    await this.prisma.notificationLog.update({
      where: { id: notificationId },
      data: {
        status: NotificationStatus.PENDING,
        attempts: 0,
        lastError: null,
      },
    });

    // Generate PDF report dynamically
    const pdfBuffer = await this.pdfGeneratorService.generateReport(log.order);

    if (log.type === NotificationType.EMAIL) {
      await this.emailQueue.add(
        'send-email',
        {
          notificationLogId: log.id,
          orderId: log.orderId,
          orderNumber: log.order.orderNumber,
          email: log.recipient,
          pdfBase64: pdfBuffer.toString('base64'),
        },
        {
          attempts: 3,
          backoff: {
            type: 'exponential',
            delay: 2000,
          },
        },
      );
    } else if (log.type === NotificationType.WHATSAPP) {
      await this.whatsAppQueue.add(
        'send-whatsapp',
        {
          notificationLogId: log.id,
          orderId: log.orderId,
          orderNumber: log.order.orderNumber,
          phone: log.recipient,
          pdfBase64: pdfBuffer.toString('base64'),
        },
        {
          attempts: 3,
          backoff: {
            type: 'exponential',
            delay: 5000,
          },
        },
      );
    }

    this.logger.log(
      `Retried ${log.type} notification for order ${log.order.orderNumber}`,
    );
  }
}
