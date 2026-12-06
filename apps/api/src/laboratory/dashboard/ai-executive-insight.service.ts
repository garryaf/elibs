import { Injectable, Logger } from '@nestjs/common';
import { OrderStatus } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import {
  LlmGatewayService,
  LlmProvider,
} from '../../common/ai/llm-gateway.service';

export type ExecutiveMetric = 'TAT' | 'CRITICAL' | 'REVENUE' | 'VOLUME';
export type ExecutiveSeverity = 'HIGH' | 'MEDIUM' | 'LOW';

export interface ExecutiveAnomalyItem {
  metric: ExecutiveMetric;
  severity: ExecutiveSeverity;
  detail: string;
  recommendation: string;
}

export interface ExecutiveInsightMetrics {
  ordersToday: number;
  avgOrders7d: number;
  revenueToday: number;
  avgRevenue7d: number;
  tatOverdueCount: number;
  criticalTodayCount: number;
}

export interface AiExecutiveInsightResult {
  provider: LlmProvider;
  model: string;
  pdpGuarded: boolean;
  cached?: boolean;
  fallbackChain: string[];
  headline: string;
  summary: string;
  anomalies: ExecutiveAnomalyItem[];
  metrics: ExecutiveInsightMetrics;
}

const EXECUTIVE_SYSTEM_PROMPT = `Anda adalah Asisten Analitik Eksekutif eLIS untuk Owner & Manager Laboratorium Klinik.
ATURAN DOMAIN KETAT:
1. Tugas Anda HANYA merangkum kinerja operasional harian & mendeteksi anomali:
   - Lonjakan TAT terlambat (overdue)
   - Tren hasil kritis hari ini
   - Anomali volume order & pendapatan vs rata-rata 7 hari terakhir
2. DILARANG menyebut data pasien, diagnosis medis, atau mengarang angka yang tidak ada di input.
3. Balas HANYA dengan JSON valid tanpa markdown tambahan:
{"headline":"judul singkat max 12 kata","summary":"ringkasan eksekutif max 35 kata","anomalies":[{"metric":"TAT|CRITICAL|REVENUE|VOLUME","severity":"HIGH|MEDIUM|LOW","detail":"penjelasan singkat","recommendation":"tindakan manajerial singkat"}]}`;

@Injectable()
export class AiExecutiveInsightService {
  private readonly logger = new Logger(AiExecutiveInsightService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly llmGateway: LlmGatewayService,
    private readonly auditService: AuditService,
  ) {}

  /**
   * 1. Context Builder: purely aggregated operational & financial KPIs (zero PII).
   */
  private async loadMetricsContext(): Promise<ExecutiveInsightMetrics> {
    const now = new Date();
    const startOfToday = new Date(now);
    startOfToday.setHours(0, 0, 0, 0);

    const startOf7d = new Date(startOfToday);
    startOf7d.setDate(startOf7d.getDate() - 7);

    const [
      ordersToday,
      orders7d,
      revenueTodayAgg,
      revenue7dAgg,
      tatOverdueCount,
      criticalTodayCount,
    ] = await Promise.all([
      this.prisma.order.count({
        where: {
          createdAt: { gte: startOfToday },
          status: { not: OrderStatus.CANCELLED },
        },
      }),
      this.prisma.order.count({
        where: {
          createdAt: { gte: startOf7d, lt: startOfToday },
          status: { not: OrderStatus.CANCELLED },
        },
      }),
      this.prisma.order.aggregate({
        _sum: { amountPaid: true },
        where: {
          paidAt: { gte: startOfToday },
          status: { not: OrderStatus.CANCELLED },
        },
      }),
      this.prisma.order.aggregate({
        _sum: { amountPaid: true },
        where: {
          paidAt: { gte: startOf7d, lt: startOfToday },
          status: { not: OrderStatus.CANCELLED },
        },
      }),
      this.prisma.order.count({
        where: {
          tatEscalatedAt: { not: null },
          status: {
            in: [
              OrderStatus.PAID,
              OrderStatus.SAMPLE_COLLECTED,
              OrderStatus.IN_ANALYSIS,
              OrderStatus.VERIFIED,
            ],
          },
        },
      }),
      this.prisma.orderDetail.count({
        where: {
          flag: 'CRITICAL',
          createdAt: { gte: startOfToday },
        },
      }),
    ]);

    return {
      ordersToday,
      avgOrders7d: Number((orders7d / 7).toFixed(1)),
      revenueToday: Number(revenueTodayAgg._sum?.amountPaid ?? 0),
      avgRevenue7d: Math.round(Number(revenue7dAgg._sum?.amountPaid ?? 0) / 7),
      tatOverdueCount,
      criticalTodayCount,
    };
  }

  /**
   * 4. Domain Rule Fallback: deterministic KPI anomaly detector.
   */
  buildDeterministicInsight(metrics: ExecutiveInsightMetrics): {
    headline: string;
    summary: string;
    anomalies: ExecutiveAnomalyItem[];
  } {
    const anomalies: ExecutiveAnomalyItem[] = [];

    if (metrics.tatOverdueCount > 0) {
      anomalies.push({
        metric: 'TAT',
        severity: metrics.tatOverdueCount >= 5 ? 'HIGH' : 'MEDIUM',
        detail: `${metrics.tatOverdueCount} order melewati target waktu TAT.`,
        recommendation:
          'Prioritaskan antrian sampel overdue & evaluasi bottleneck analis/validasi dokter.',
      });
    }

    if (metrics.criticalTodayCount > 0) {
      anomalies.push({
        metric: 'CRITICAL',
        severity: metrics.criticalTodayCount >= 3 ? 'HIGH' : 'MEDIUM',
        detail: `Tercatat ${metrics.criticalTodayCount} temuan nilai kritis hari ini.`,
        recommendation:
          'Pastikan seluruh nilai kritis sudah tereskalasi dan terkonfirmasi ke dokter pengirim.',
      });
    }

    if (metrics.avgRevenue7d > 0) {
      const revDeltaPct =
        ((metrics.revenueToday - metrics.avgRevenue7d) / metrics.avgRevenue7d) *
        100;
      if (revDeltaPct <= -30) {
        anomalies.push({
          metric: 'REVENUE',
          severity: 'MEDIUM',
          detail: `Pendapatan hari ini turun ${Math.abs(Math.round(revDeltaPct))}% dibanding rata-rata 7 hari.`,
          recommendation:
            'Cek status pembayaran tertunda di Kasir atau keterlambatan tagihan partner B2B.',
        });
      } else if (revDeltaPct >= 50) {
        anomalies.push({
          metric: 'REVENUE',
          severity: 'LOW',
          detail: `Lonjakan pendapatan +${Math.round(revDeltaPct)}% di atas rata-rata 7 hari.`,
          recommendation:
            'Rekonsiliasi setoran kasir & siapkan stok reagen untuk menjaga kapasitas layanan.',
        });
      }
    }

    if (metrics.avgOrders7d > 0) {
      const volDeltaPct =
        ((metrics.ordersToday - metrics.avgOrders7d) / metrics.avgOrders7d) *
        100;
      if (volDeltaPct >= 50) {
        anomalies.push({
          metric: 'VOLUME',
          severity: 'MEDIUM',
          detail: `Volume order hari ini (${metrics.ordersToday}) naik +${Math.round(volDeltaPct)}% vs rata-rata 7 hari (${metrics.avgOrders7d}).`,
          recommendation:
            'Pertimbangkan realokasi petugas sampling/analis agar SLA TAT tetap terjaga.',
        });
      } else if (volDeltaPct <= -35) {
        anomalies.push({
          metric: 'VOLUME',
          severity: 'LOW',
          detail: `Volume order hari ini (${metrics.ordersToday}) lebih rendah ${Math.abs(Math.round(volDeltaPct))}% dari rata-rata 7 hari.`,
          recommendation:
            'Pantau jadwal MCU massal & kunjungan rujukan partner hari ini.',
        });
      }
    }

    const highCount = anomalies.filter((a) => a.severity === 'HIGH').length;
    const headline =
      highCount > 0
        ? `Perlu Perhatian: ${highCount} Anomali Prioritas Tinggi Hari Ini`
        : anomalies.length > 0
          ? `${anomalies.length} Catatan Operasional & Tren Harian`
          : 'Operasional Harian Stabil & Sesuai Target';

    const summary =
      `Order hari ini ${metrics.ordersToday} (rerata 7h: ${metrics.avgOrders7d}), ` +
      `TAT terlambat ${metrics.tatOverdueCount}, dan nilai kritis ${metrics.criticalTodayCount}.`;

    return { headline, summary, anomalies: anomalies.slice(0, 4) };
  }

  /**
   * 3. Structured Output / Validator
   */
  parseAndValidateLlmOutput(
    rawContent: string,
  ): {
    headline: string;
    summary: string;
    anomalies: ExecutiveAnomalyItem[];
  } | null {
    const jsonMatch = rawContent.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return null;

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(jsonMatch[0]);
    } catch {
      return null;
    }

    if (
      typeof parsed.headline !== 'string' ||
      typeof parsed.summary !== 'string'
    ) {
      return null;
    }

    const validMetrics = new Set<ExecutiveMetric>([
      'TAT',
      'CRITICAL',
      'REVENUE',
      'VOLUME',
    ]);
    const validSev = new Set<ExecutiveSeverity>(['HIGH', 'MEDIUM', 'LOW']);
    const rawAnomalies = Array.isArray(parsed.anomalies)
      ? parsed.anomalies
      : [];

    const anomalies: ExecutiveAnomalyItem[] = [];
    for (const item of rawAnomalies) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const metric = validMetrics.has(rec.metric as ExecutiveMetric)
        ? (rec.metric as ExecutiveMetric)
        : 'VOLUME';
      const severity = validSev.has(rec.severity as ExecutiveSeverity)
        ? (rec.severity as ExecutiveSeverity)
        : 'MEDIUM';
      if (typeof rec.detail !== 'string' || typeof rec.recommendation !== 'string') {
        continue;
      }
      anomalies.push({
        metric,
        severity,
        detail: rec.detail.trim().slice(0, 200),
        recommendation: rec.recommendation.trim().slice(0, 200),
      });
      if (anomalies.length >= 4) break;
    }

    return {
      headline: parsed.headline.trim().slice(0, 120),
      summary: parsed.summary.trim().slice(0, 260),
      anomalies,
    };
  }

  async generateDailyInsight(
    userId: string,
  ): Promise<AiExecutiveInsightResult> {
    const metrics = await this.loadMetricsContext();
    const deterministic = this.buildDeterministicInsight(metrics);

    const userPrompt = [
      `Metrik Operasional Harian (Tanpa PII):`,
      `- Order hari ini: ${metrics.ordersToday} (Rata-rata 7 hari: ${metrics.avgOrders7d})`,
      `- Pendapatan hari ini: Rp${metrics.revenueToday} (Rata-rata 7 hari: Rp${metrics.avgRevenue7d})`,
      `- Order TAT terlambat aktif: ${metrics.tatOverdueCount}`,
      `- Nilai kritis hari ini: ${metrics.criticalTodayCount}`,
    ].join('\n');

    const todayKey = new Date().toISOString().slice(0, 10);
    const llmRes = await this.llmGateway.complete({
      systemPrompt: EXECUTIVE_SYSTEM_PROMPT,
      userPrompt,
      cacheNamespace: 'exec-insight',
      cacheScopeId: todayKey,
      temperature: 0.2,
      maxTokens: 450,
      title: 'eLIS Executive Insight Assistant',
    });

    let finalBody = deterministic;
    let finalProvider = llmRes.provider;
    let finalModel = llmRes.model;

    if (llmRes.content) {
      const parsed = this.parseAndValidateLlmOutput(llmRes.content);
      if (parsed) {
        finalBody = parsed;
      } else {
        finalProvider = 'RULE_ENGINE';
        finalModel = 'local-rules-v1';
      }
    }

    try {
      await this.auditService.log(
        userId,
        'AI_EXECUTIVE_INSIGHT',
        'Dashboard',
        todayKey,
        null,
        {
          provider: finalProvider,
          model: finalModel,
          anomalyCount: finalBody.anomalies.length,
          pdpGuarded: llmRes.pdpGuarded,
          cached: Boolean(llmRes.cached),
        },
      );
    } catch (err: any) {
      this.logger.warn(`Audit log failed: ${err?.message}`);
    }

    return {
      provider: finalProvider,
      model: finalModel,
      pdpGuarded: llmRes.pdpGuarded,
      cached: llmRes.cached,
      fallbackChain: llmRes.fallbackChain,
      ...finalBody,
      metrics,
    };
  }
}
