import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { OrderStatus } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import {
  buildEncounterPayload,
  buildServiceRequestPayload,
  buildSpecimenPayload,
  buildObservationPayload,
  buildDiagnosticReportPayload,
} from './satusehat-fhir.mapper';

interface TokenCacheEntry {
  token: string;
  expiresAt: number;
}

@Injectable()
export class SatusehatService {
  private readonly logger = new Logger(SatusehatService.name);
  private readonly tokenCache = new Map<string, TokenCacheEntry>();

  constructor(private readonly prisma: PrismaService) {}

  private getBaseUrls(env?: string | null) {
    const isProd = env?.toUpperCase() === 'PRODUCTION';
    return {
      authUrl: isProd
        ? 'https://api-satusehat.kemkes.go.id/oauth2/v1'
        : 'https://api-satusehat-stg.dto.kemkes.go.id/oauth2/v1',
      fhirUrl: isProd
        ? 'https://api-satusehat.kemkes.go.id/fhir-r4/v1'
        : 'https://api-satusehat-stg.dto.kemkes.go.id/fhir-r4/v1',
    };
  }

  private async getAccessToken(
    clinicId: string,
    clientId: string,
    clientSecret: string,
    env?: string | null,
  ): Promise<string> {
    const cacheKey = `${clinicId}:${env || 'SANDBOX'}`;
    const cached = this.tokenCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now() + 60_000) {
      return cached.token;
    }

    const { authUrl } = this.getBaseUrls(env);
    const body = new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
    });

    const res = await fetch(
      `${authUrl}/accesstoken?grant_type=client_credentials`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
      },
    );

    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`OAuth2 SATUSEHAT gagal (${res.status}): ${txt}`);
    }

    const json = (await res.json()) as {
      access_token: string;
      expires_in?: number | string;
    };
    const expiresInSec = Number(json.expires_in) || 1800;
    this.tokenCache.set(cacheKey, {
      token: json.access_token,
      expiresAt: Date.now() + expiresInSec * 1000,
    });

    return json.access_token;
  }

  private async fhirPost(
    fhirUrl: string,
    token: string,
    resourceType: string,
    payload: Record<string, any>,
  ): Promise<string> {
    const res = await fetch(`${fhirUrl}/${resourceType}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const text = await res.text();
    if (!res.ok) {
      throw new Error(`FHIR POST ${resourceType} gagal (${res.status}): ${text}`);
    }

    const parsed = JSON.parse(text) as { id?: string };
    if (!parsed.id) {
      throw new Error(`FHIR POST ${resourceType} tidak mengembalikan id`);
    }
    return parsed.id;
  }

  private async resolvePatientIhs(
    fhirUrl: string,
    token: string,
    patient: { id: string; nik: string; satusehatIhsNumber: string | null },
  ): Promise<string> {
    if (patient.satusehatIhsNumber) return patient.satusehatIhsNumber;

    const identifier = encodeURIComponent(
      `https://fhir.kemkes.go.id/id/nik|${patient.nik}`,
    );
    const res = await fetch(`${fhirUrl}/Patient?identifier=${identifier}`, {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (!res.ok) {
      throw new Error(`Lookup Patient IHS gagal (${res.status})`);
    }

    const bundle = (await res.json()) as {
      entry?: Array<{ resource?: { id?: string } }>;
    };
    const ihs = bundle.entry?.[0]?.resource?.id;
    if (!ihs) {
      throw new Error(`IHS Number tidak ditemukan di SATUSEHAT untuk NIK ${patient.nik}`);
    }

    await this.prisma.patient.update({
      where: { id: patient.id },
      data: { satusehatIhsNumber: ihs },
    });
    return ihs;
  }

  async syncOrderToSatusehat(orderId: string) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: {
        patient: true,
        clinic: true,
        doctor: true,
        visit: true,
        specimens: true,
        orderDetails: {
          include: { test: true },
        },
      },
    });

    if (!order) {
      throw new NotFoundException('Order tidak ditemukan');
    }

    if (
      order.status !== OrderStatus.APPROVED &&
      order.status !== OrderStatus.NOTIFIED
    ) {
      throw new BadRequestException(
        'Hanya order berstatus APPROVED atau NOTIFIED yang dapat disinkronkan ke SATUSEHAT.',
      );
    }

    // Resolve clinic credentials (order.clinic or primary active clinic with SATUSEHAT config)
    const clinic =
      order.clinic?.satusehatOrgId &&
      order.clinic?.satusehatClientId &&
      order.clinic?.satusehatClientSecret
        ? order.clinic
        : await this.prisma.clinic.findFirst({
            where: {
              deletedAt: null,
              isActive: true,
              satusehatOrgId: { not: null },
              satusehatClientId: { not: null },
              satusehatClientSecret: { not: null },
            },
          });

    if (
      !clinic?.satusehatOrgId ||
      !clinic?.satusehatClientId ||
      !clinic?.satusehatClientSecret
    ) {
      await this.prisma.order.update({
        where: { id: order.id },
        data: {
          satusehatSyncStatus: 'SKIPPED',
          satusehatLastError:
            'Kredensial SATUSEHAT faskes belum dikonfigurasi di Pengaturan SATUSEHAT.',
        },
      });
      return {
        orderId: order.id,
        status: 'SKIPPED',
        message: 'Kredensial SATUSEHAT belum dikonfigurasi.',
      };
    }

    try {
      const token = await this.getAccessToken(
        clinic.id,
        clinic.satusehatClientId,
        clinic.satusehatClientSecret,
        clinic.satusehatEnv,
      );
      const { fhirUrl } = this.getBaseUrls(clinic.satusehatEnv);

      // 1. Patient IHS
      const patientIhs = await this.resolvePatientIhs(
        fhirUrl,
        token,
        order.patient,
      );

      // 2. Encounter (Visit)
      let encounterId = order.visit.satusehatEncounterId;
      if (!encounterId) {
        encounterId = await this.fhirPost(
          fhirUrl,
          token,
          'Encounter',
          buildEncounterPayload({
            visitNumber: order.visit.visitNumber,
            orgId: clinic.satusehatOrgId,
            clinicName: clinic.name,
            patientIhs,
            patientName: order.patient.name,
            practitionerIhs: order.doctor?.satusehatIhsNumber,
            practitionerName: order.doctor?.name,
            startedAt: order.visit.registrationDate,
          }),
        );
        await this.prisma.visit.update({
          where: { id: order.visit.id },
          data: { satusehatEncounterId: encounterId },
        });
      }

      // 3. ServiceRequest per OrderDetail (requires loincCode or fallback test.code)
      const serviceRequestIds: string[] = [];
      for (const detail of order.orderDetails) {
        const loincCode = detail.test.loincCode;
        if (!loincCode) continue;

        let srId = detail.satusehatServiceRequestId;
        if (!srId) {
          srId = await this.fhirPost(
            fhirUrl,
            token,
            'ServiceRequest',
            buildServiceRequestPayload({
              orderNumber: order.orderNumber,
              detailId: detail.id,
              orgId: clinic.satusehatOrgId,
              patientIhs,
              encounterId,
              loincCode,
              loincDisplay: detail.test.loincDisplay || detail.test.name,
              testCode: detail.test.code,
              testName: detail.test.name,
              authoredOn: order.createdAt,
              practitionerIhs: order.doctor?.satusehatIhsNumber,
            }),
          );
          await this.prisma.orderDetail.update({
            where: { id: detail.id },
            data: { satusehatServiceRequestId: srId },
          });
        }
        serviceRequestIds.push(srId);
      }

      if (serviceRequestIds.length === 0) {
        throw new Error(
          'Tidak ada parameter tes pada order ini yang memiliki kode LOINC di Master Tes.',
        );
      }

      // 4. Specimen
      const specimenIds: string[] = [];
      for (const spec of order.specimens) {
        let specId = spec.satusehatSpecimenId;
        if (!specId) {
          specId = await this.fhirPost(
            fhirUrl,
            token,
            'Specimen',
            buildSpecimenPayload({
              barcode: spec.barcode,
              sampleTypeCode: spec.sampleTypeCode,
              orgId: clinic.satusehatOrgId,
              patientIhs,
              serviceRequestIds,
              collectedAt: spec.collectedAt,
            }),
          );
          await this.prisma.specimen.update({
            where: { id: spec.id },
            data: { satusehatSpecimenId: specId },
          });
        }
        specimenIds.push(specId);
      }

      // 5. Observation per OrderDetail with LOINC + resultValue
      const observationIds: string[] = [];
      for (const detail of order.orderDetails) {
        if (!detail.test.loincCode || !detail.resultValue) continue;
        const srId =
          detail.satusehatServiceRequestId || serviceRequestIds[0];

        let obsId = detail.satusehatObservationId;
        if (!obsId) {
          obsId = await this.fhirPost(
            fhirUrl,
            token,
            'Observation',
            buildObservationPayload({
              detailId: detail.id,
              orgId: clinic.satusehatOrgId,
              patientIhs,
              encounterId,
              serviceRequestId: srId,
              specimenId: specimenIds[0] || null,
              loincCode: detail.test.loincCode,
              loincDisplay: detail.test.loincDisplay || detail.test.name,
              resultValue: detail.resultValue,
              unit: detail.test.unit,
              ucumUnit: detail.test.ucumUnit,
              flag: detail.flag,
              effectiveAt: detail.resultEnteredAt || order.updatedAt,
              practitionerIhs: order.doctor?.satusehatIhsNumber,
            }),
          );
          await this.prisma.orderDetail.update({
            where: { id: detail.id },
            data: { satusehatObservationId: obsId },
          });
        }
        observationIds.push(obsId);
      }

      // 6. DiagnosticReport
      let drId = order.satusehatDiagnosticReportId;
      if (!drId) {
        drId = await this.fhirPost(
          fhirUrl,
          token,
          'DiagnosticReport',
          buildDiagnosticReportPayload({
            orderNumber: order.orderNumber,
            orgId: clinic.satusehatOrgId,
            patientIhs,
            encounterId,
            serviceRequestIds,
            specimenIds,
            observationIds,
            conclusion: order.interpretation,
            issuedAt: order.approvedAt || new Date(),
            practitionerIhs: order.doctor?.satusehatIhsNumber,
          }),
        );
      }

      await this.prisma.order.update({
        where: { id: order.id },
        data: {
          satusehatDiagnosticReportId: drId,
          satusehatSyncStatus: 'SYNCED',
          satusehatSyncedAt: new Date(),
          satusehatLastError: null,
        },
      });

      return {
        orderId: order.id,
        status: 'SYNCED',
        diagnosticReportId: drId,
        observationCount: observationIds.length,
      };
    } catch (err: any) {
      const msg = err?.message || 'Gagal sinkronisasi ke SATUSEHAT';
      this.logger.warn(`SATUSEHAT sync failed for ${order.orderNumber}: ${msg}`);
      await this.prisma.order.update({
        where: { id: order.id },
        data: {
          satusehatSyncStatus: 'FAILED',
          satusehatLastError: msg,
        },
      });
      return {
        orderId: order.id,
        status: 'FAILED',
        message: msg,
      };
    }
  }

  async getConfig() {
    const clinic = await this.prisma.clinic.findFirst({
      where: { deletedAt: null, isActive: true },
      orderBy: { createdAt: 'asc' },
    });
    if (!clinic) return null;

    return {
      clinicId: clinic.id,
      clinicName: clinic.name,
      satusehatOrgId: clinic.satusehatOrgId ?? '',
      satusehatClientId: clinic.satusehatClientId ?? '',
      hasClientSecret: Boolean(clinic.satusehatClientSecret),
      satusehatEnv: clinic.satusehatEnv ?? 'SANDBOX',
    };
  }

  async updateConfig(dto: {
    clinicId?: string;
    satusehatOrgId: string;
    satusehatClientId: string;
    satusehatClientSecret?: string;
    satusehatEnv: 'SANDBOX' | 'PRODUCTION';
  }) {
    const clinic = dto.clinicId
      ? await this.prisma.clinic.findUnique({ where: { id: dto.clinicId } })
      : await this.prisma.clinic.findFirst({
          where: { deletedAt: null, isActive: true },
          orderBy: { createdAt: 'asc' },
        });

    if (!clinic) {
      throw new NotFoundException('Data klinik aktif tidak ditemukan');
    }

    const updated = await this.prisma.clinic.update({
      where: { id: clinic.id },
      data: {
        satusehatOrgId: dto.satusehatOrgId.trim(),
        satusehatClientId: dto.satusehatClientId.trim(),
        ...(dto.satusehatClientSecret?.trim()
          ? { satusehatClientSecret: dto.satusehatClientSecret.trim() }
          : {}),
        satusehatEnv: dto.satusehatEnv,
      },
    });

    this.tokenCache.clear();

    return {
      clinicId: updated.id,
      clinicName: updated.name,
      satusehatOrgId: updated.satusehatOrgId,
      satusehatClientId: updated.satusehatClientId,
      hasClientSecret: Boolean(updated.satusehatClientSecret),
      satusehatEnv: updated.satusehatEnv,
    };
  }

  async testConnection() {
    const clinic = await this.prisma.clinic.findFirst({
      where: {
        deletedAt: null,
        isActive: true,
        satusehatOrgId: { not: null },
        satusehatClientId: { not: null },
        satusehatClientSecret: { not: null },
      },
    });
    if (
      !clinic?.satusehatClientId ||
      !clinic?.satusehatClientSecret
    ) {
      throw new BadRequestException(
        'Lengkapi Organization ID, Client ID, dan Client Secret terlebih dahulu.',
      );
    }

    await this.getAccessToken(
      clinic.id,
      clinic.satusehatClientId,
      clinic.satusehatClientSecret,
      clinic.satusehatEnv,
    );

    return {
      connected: true,
      environment: clinic.satusehatEnv ?? 'SANDBOX',
      orgId: clinic.satusehatOrgId,
    };
  }

  async getSyncOverview() {
    const [syncedCount, failedCount, skippedCount, recentOrders] =
      await Promise.all([
        this.prisma.order.count({
          where: { satusehatSyncStatus: 'SYNCED' },
        }),
        this.prisma.order.count({
          where: { satusehatSyncStatus: 'FAILED' },
        }),
        this.prisma.order.count({
          where: { satusehatSyncStatus: 'SKIPPED' },
        }),
        this.prisma.order.findMany({
          where: {
            status: { in: [OrderStatus.APPROVED, OrderStatus.NOTIFIED] },
          },
          select: {
            id: true,
            orderNumber: true,
            status: true,
            satusehatSyncStatus: true,
            satusehatDiagnosticReportId: true,
            satusehatSyncedAt: true,
            satusehatLastError: true,
            approvedAt: true,
            patient: { select: { name: true, mrn: true } },
          },
          orderBy: { approvedAt: 'desc' },
          take: 30,
        }),
      ]);

    return {
      summary: {
        syncedCount,
        failedCount,
        skippedCount,
      },
      recentOrders,
    };
  }
}
