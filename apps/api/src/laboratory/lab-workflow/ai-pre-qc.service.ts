import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import {
  LlmGatewayService,
  LlmProvider,
} from '../../common/ai/llm-gateway.service';
import { AiPreQcDto } from './dto/ai-pre-qc.dto';

export type PreQcStatus = 'PASS' | 'REVIEW' | 'HOLD';
export type PreQcSeverity = 'CRITICAL' | 'WARNING' | 'INFO';

export interface PreQcAlertItem {
  testCode: string;
  testName: string;
  severity: PreQcSeverity;
  issue: string;
  action: string;
  shouldRepeatTest: boolean;
  deltaPercent?: number | null;
}

export interface AiPreQcResult {
  provider: LlmProvider;
  model: string;
  pdpGuarded: boolean;
  cached?: boolean;
  fallbackChain: string[];
  overallStatus: PreQcStatus;
  summary: string;
  alerts: PreQcAlertItem[];
}

interface PreQcTestContext {
  testId: string;
  testCode: string;
  testName: string;
  unit: string;
  resultValue: string;
  numericValue: number | null;
  minRef: number | null;
  maxRef: number | null;
  criticalMin: number | null;
  criticalMax: number | null;
  previousValue: string | null;
  deltaPercent: number | null;
  deltaThreshold: number | null;
}

const PRE_QC_SYSTEM_PROMPT = `Anda adalah Asisten Pre-QC & Delta Check Laboratorium eLIS untuk Analis Laboratorium.
ATURAN DOMAIN KETAT:
1. Tugas Anda HANYA memeriksa kelayakan analitik hasil lab sebelum verifikasi ke dokter:
   - Nilai ekstrem / tidak masuk akal secara fisiologis (nilai negatif, >3x batas atas referensi, salah ketik desimal, dugaan sampel hemolisis/encer).
   - Nilai melewati batas kritis (criticalMin / criticalMax).
   - Perubahan delta ekstrem dibanding hasil pasien sebelumnya.
2. ATURAN NILAI AMBANG BATAS / RINGAN (WAJIB DIPATUHI):
   - Jika nilai hanya sedikit di atas/bawah rentang referensi (borderline / HIGH / LOW ringan) tetapi MASIH di dalam batas kritis dan <3x batas atas, itu WAJAR secara analitik (biarkan Dokter PK yang menilai klinisnya).
   - JANGAN sarankan repeat test ("shouldRepeatTest": false) dan JANGAN beri status "HOLD" untuk nilai ambang batas ringan.
   - Jika Ref:- (nilai rujukan belum dikonfigurasi) tetapi angka hasil terisi, JANGAN katakan "tidak terukur".
3. DILARANG memberikan diagnosis klinis, nama penyakit, atau saran terapi/obat.
4. HANYA referensikan testCode yang ada di data input.
5. Balas HANYA dengan JSON valid tanpa markdown tambahan:
{"overallStatus":"PASS|REVIEW|HOLD","summary":"ringkasan singkat max 25 kata","alerts":[{"testCode":"KODE","severity":"CRITICAL|WARNING|INFO","issue":"temuan singkat","action":"saran tindakan QC/repeat","shouldRepeatTest":true|false}]}`;

@Injectable()
export class AiPreQcService {
  private readonly logger = new Logger(AiPreQcService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly llmGateway: LlmGatewayService,
    private readonly auditService: AuditService,
  ) {}

  /**
   * 1. Context Builder: extracts non-PII lab results, reference ranges, and previous results.
   */
  private async buildOrderContext(orderId: string, dto?: AiPreQcDto) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: {
        id: true,
        patientId: true,
        patient: {
          select: {
            gender: true,
            dateOfBirth: true,
          },
        },
        orderDetails: {
          select: {
            id: true,
            testId: true,
            resultValue: true,
            test: {
              select: {
                id: true,
                code: true,
                name: true,
                unit: true,
                deltaAlertThreshold: true,
                referenceValues: {
                  select: {
                    gender: true,
                    minAge: true,
                    maxAge: true,
                    minRef: true,
                    maxRef: true,
                    criticalMin: true,
                    criticalMax: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!order) {
      throw new NotFoundException(`Order ${orderId} not found`);
    }

    const draftMap = new Map(
      (dto?.draftResults ?? []).map((d) => [d.testId, d.resultValue]),
    );

    const ageYears = order.patient?.dateOfBirth
      ? Math.max(
          0,
          Math.floor(
            (Date.now() - new Date(order.patient.dateOfBirth).getTime()) /
              (365.25 * 24 * 60 * 60 * 1000),
          ),
        )
      : null;

    const testIds = order.orderDetails.map((d) => d.testId);
    const previousDetails = await this.prisma.orderDetail.findMany({
      where: {
        testId: { in: testIds },
        resultValue: { not: null },
        order: {
          patientId: order.patientId,
          id: { not: orderId },
        },
      },
      orderBy: { createdAt: 'desc' },
      select: {
        testId: true,
        resultValue: true,
      },
    });

    const prevMap = new Map<string, string>();
    for (const prev of previousDetails) {
      if (!prevMap.has(prev.testId) && prev.resultValue) {
        prevMap.set(prev.testId, prev.resultValue);
      }
    }

    const items: PreQcTestContext[] = order.orderDetails.map((d) => {
      const rawVal = (draftMap.get(d.testId) ?? d.resultValue ?? '').trim();
      const numVal =
        rawVal !== '' && !Number.isNaN(Number(rawVal)) ? Number(rawVal) : null;

      const matchedRef =
        d.test.referenceValues.find(
          (r) =>
            r.gender === order.patient?.gender &&
            (ageYears === null || (ageYears >= r.minAge && ageYears <= r.maxAge)),
        ) ?? d.test.referenceValues[0];

      const prevStr = prevMap.get(d.testId) ?? null;
      const prevNum =
        prevStr !== null && !Number.isNaN(Number(prevStr))
          ? Number(prevStr)
          : null;

      let deltaPercent: number | null = null;
      if (numVal !== null && prevNum !== null && prevNum !== 0) {
        deltaPercent = Number(
          (((numVal - prevNum) / Math.abs(prevNum)) * 100).toFixed(1),
        );
      }

      return {
        testId: d.testId,
        testCode: d.test.code,
        testName: d.test.name,
        unit: d.test.unit ?? '',
        resultValue: rawVal,
        numericValue: numVal,
        minRef: matchedRef ? Number(matchedRef.minRef) : null,
        maxRef: matchedRef ? Number(matchedRef.maxRef) : null,
        criticalMin:
          matchedRef?.criticalMin !== null && matchedRef?.criticalMin !== undefined
            ? Number(matchedRef.criticalMin)
            : null,
        criticalMax:
          matchedRef?.criticalMax !== null && matchedRef?.criticalMax !== undefined
            ? Number(matchedRef.criticalMax)
            : null,
        previousValue: prevStr,
        deltaPercent,
        deltaThreshold:
          d.test.deltaAlertThreshold !== null
            ? Number(d.test.deltaAlertThreshold)
            : null,
      };
    });

    return {
      gender: order.patient?.gender ?? null,
      ageYears,
      items,
    };
  }

  /**
   * 4. Domain Rule Fallback: deterministic Pre-QC & Delta Check rules.
   */
  buildDeterministicPreQc(items: PreQcTestContext[]): {
    overallStatus: PreQcStatus;
    summary: string;
    alerts: PreQcAlertItem[];
  } {
    const alerts: PreQcAlertItem[] = [];

    for (const item of items) {
      if (!item.resultValue) {
        alerts.push({
          testCode: item.testCode,
          testName: item.testName,
          severity: 'WARNING',
          issue: 'Nilai hasil belum diisi.',
          action: 'Lengkapi hasil sebelum verifikasi ke dokter.',
          shouldRepeatTest: false,
        });
        continue;
      }

      if (item.numericValue !== null) {
        if (item.minRef !== null && item.minRef >= 0 && item.numericValue < 0) {
          alerts.push({
            testCode: item.testCode,
            testName: item.testName,
            severity: 'CRITICAL',
            issue: `Nilai negatif (${item.numericValue}) tidak valid secara analitik.`,
            action: 'Periksa ulang input angka atau ulangi pembacaan alat.',
            shouldRepeatTest: true,
            deltaPercent: item.deltaPercent,
          });
          continue;
        }

        const isCriticalLow =
          item.criticalMin !== null && item.numericValue <= item.criticalMin;
        const isCriticalHigh =
          item.criticalMax !== null && item.numericValue >= item.criticalMax;
        const isExtremeMultiplier =
          item.maxRef !== null && item.maxRef > 0 && item.numericValue > item.maxRef * 3;

        if (isCriticalLow || isCriticalHigh || isExtremeMultiplier) {
          alerts.push({
            testCode: item.testCode,
            testName: item.testName,
            severity: 'CRITICAL',
            issue: `Nilai ekstrem ${item.numericValue} ${item.unit} di luar batas kritis/kewajaran.`,
            action:
              'Lakukan pemeriksaan ulang (duplo/repeat test) & cek integritas sampel sebelum kirim ke dokter.',
            shouldRepeatTest: true,
            deltaPercent: item.deltaPercent,
          });
          continue;
        }
      }

      const threshold = item.deltaThreshold ?? 40;
      if (
        item.deltaPercent !== null &&
        Math.abs(item.deltaPercent) >= threshold
      ) {
        alerts.push({
          testCode: item.testCode,
          testName: item.testName,
          severity: 'WARNING',
          issue: `Perubahan delta ${item.deltaPercent > 0 ? '+' : ''}${item.deltaPercent}% vs hasil sebelumnya (${item.previousValue}).`,
          action:
            'Verifikasi identitas sampel & pertimbangkan repeat test bila tidak sesuai klinis.',
          shouldRepeatTest: true,
          deltaPercent: item.deltaPercent,
        });
      }
    }

    const hasCritical = alerts.some((a) => a.severity === 'CRITICAL');
    const hasWarning = alerts.some((a) => a.severity === 'WARNING');
    const overallStatus: PreQcStatus = hasCritical
      ? 'HOLD'
      : hasWarning
        ? 'REVIEW'
        : 'PASS';

    const summary =
      alerts.length === 0
        ? 'Semua parameter lolos Pre-QC & delta check; siap diverifikasi.'
        : `${alerts.length} parameter memerlukan pengecekan QC/delta sebelum kirim ke dokter.`;

    return { overallStatus, summary, alerts: alerts.slice(0, 8) };
  }

  private buildAnonymizedPrompt(
    gender: string | null,
    ageYears: number | null,
    items: PreQcTestContext[],
  ): string {
    const demo = [
      ageYears !== null ? `Usia=${ageYears}th` : null,
      gender ? `Gender=${gender}` : null,
    ]
      .filter(Boolean)
      .join(', ');

    const lines = items.map((i) => {
      const ref =
        i.minRef !== null || i.maxRef !== null
          ? `Ref:${i.minRef ?? '-'}-${i.maxRef ?? '-'}`
          : 'Ref:-';
      const crit =
        i.criticalMin !== null || i.criticalMax !== null
          ? `Crit:${i.criticalMin ?? '-'}/${i.criticalMax ?? '-'}`
          : '';
      const delta =
        i.previousValue !== null
          ? `Prev:${i.previousValue} (${i.deltaPercent !== null ? `${i.deltaPercent}%` : 'n/a'})`
          : 'Prev:tidak ada';
      return `${i.testCode}|${i.testName}|Hasil:${i.resultValue || 'KOSONG'} ${i.unit}|${ref}|${crit}|${delta}`;
    });

    return [
      `Demografi Anonim: ${demo || 'tidak spesifik'}`,
      `Daftar Parameter:\n${lines.join('\n')}`,
    ].join('\n\n');
  }

  /**
   * Checks if a test value truly warrants analytical repeat/hold (extreme, critical, negative, or delta spike).
   * Mildly abnormal / borderline values within critical limits return false.
   */
  private isAnalyticallyExtremeOrDelta(item: PreQcTestContext): {
    isCritical: boolean;
    isDeltaOrMissing: boolean;
  } {
    if (!item.resultValue) {
      return { isCritical: false, isDeltaOrMissing: true };
    }
    if (item.numericValue !== null) {
      const isNegative =
        item.minRef !== null && item.minRef >= 0 && item.numericValue < 0;
      const isCriticalLow =
        item.criticalMin !== null && item.numericValue <= item.criticalMin;
      const isCriticalHigh =
        item.criticalMax !== null && item.numericValue >= item.criticalMax;
      const isExtremeMultiplier =
        item.maxRef !== null &&
        item.maxRef > 0 &&
        item.numericValue > item.maxRef * 3;
      if (isNegative || isCriticalLow || isCriticalHigh || isExtremeMultiplier) {
        return { isCritical: true, isDeltaOrMissing: false };
      }
    }
    const threshold = item.deltaThreshold ?? 40;
    const isDeltaSpike =
      item.deltaPercent !== null && Math.abs(item.deltaPercent) >= threshold;
    return { isCritical: false, isDeltaOrMissing: isDeltaSpike };
  }

  /**
   * 3. Structured Output / Validator
   */
  parseAndValidateLlmOutput(
    rawContent: string,
    items: PreQcTestContext[],
  ): {
    overallStatus: PreQcStatus;
    summary: string;
    alerts: PreQcAlertItem[];
  } | null {
    const jsonMatch = rawContent.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return null;

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(jsonMatch[0]);
    } catch {
      return null;
    }

    const itemByCode = new Map(items.map((i) => [i.testCode.toUpperCase(), i]));
    const rawAlerts = Array.isArray(parsed.alerts) ? parsed.alerts : [];
    const alerts: PreQcAlertItem[] = [];

    for (const a of rawAlerts) {
      if (!a || typeof a !== 'object') continue;
      const rec = a as Record<string, unknown>;
      const code =
        typeof rec.testCode === 'string' ? rec.testCode.trim().toUpperCase() : '';
      const matched = itemByCode.get(code);
      if (!matched) continue;

      const check = this.isAnalyticallyExtremeOrDelta(matched);
      let severity: PreQcSeverity =
        rec.severity === 'CRITICAL'
          ? 'CRITICAL'
          : rec.severity === 'INFO'
            ? 'INFO'
            : 'WARNING';
      let shouldRepeatTest = Boolean(rec.shouldRepeatTest);

      // Guardrail: never allow LLM to demand repeat test or HOLD for mild/borderline values
      if (!check.isCritical && !check.isDeltaOrMissing) {
        shouldRepeatTest = false;
        severity = 'INFO';
      }

      alerts.push({
        testCode: matched.testCode,
        testName: matched.testName,
        severity,
        issue:
          typeof rec.issue === 'string' && rec.issue.trim()
            ? rec.issue.trim().slice(0, 200)
            : 'Catatan parameter.',
        action:
          !check.isCritical && !check.isDeltaOrMissing
            ? 'Nilai dalam batas kelayakan analitik; lanjutkan verifikasi ke dokter.'
            : typeof rec.action === 'string' && rec.action.trim()
              ? rec.action.trim().slice(0, 200)
              : 'Periksa ulang hasil sebelum verifikasi.',
        shouldRepeatTest,
        deltaPercent: matched.deltaPercent,
      });

      if (alerts.length >= 8) break;
    }

    const hasCritical = alerts.some((x) => x.severity === 'CRITICAL');
    const hasWarning = alerts.some((x) => x.severity === 'WARNING');
    const overallStatus: PreQcStatus = hasCritical
      ? 'HOLD'
      : hasWarning
        ? 'REVIEW'
        : 'PASS';

    const summary =
      overallStatus === 'PASS'
        ? 'Semua parameter layak secara analitik (tidak ada nilai kritis/ekstrem); siap diverifikasi.'
        : typeof parsed.summary === 'string' && parsed.summary.trim()
          ? parsed.summary.trim().slice(0, 240)
          : `${alerts.length} catatan Pre-QC ditemukan.`;

    return { overallStatus, summary, alerts };
  }

  async analyzeOrder(
    orderId: string,
    userId: string,
    dto?: AiPreQcDto,
  ): Promise<AiPreQcResult> {
    const ctx = await this.buildOrderContext(orderId, dto);
    const deterministic = this.buildDeterministicPreQc(ctx.items);
    const userPrompt = this.buildAnonymizedPrompt(
      ctx.gender,
      ctx.ageYears,
      ctx.items,
    );

    const llmRes = await this.llmGateway.complete({
      systemPrompt: PRE_QC_SYSTEM_PROMPT,
      userPrompt,
      cacheNamespace: 'pre-qc',
      cacheScopeId: orderId,
      temperature: 0.1,
      maxTokens: 500,
      title: 'eLIS Lab Pre-QC & Delta Assistant',
    });

    let finalBody = deterministic;
    let finalProvider = llmRes.provider;
    let finalModel = llmRes.model;

    if (llmRes.content) {
      const parsed = this.parseAndValidateLlmOutput(llmRes.content, ctx.items);
      if (parsed) {
        // Never drop deterministic CRITICAL alerts
        const seenCodes = new Set(parsed.alerts.map((a) => a.testCode));
        const criticalFallbacks = deterministic.alerts.filter(
          (a) => a.severity === 'CRITICAL' && !seenCodes.has(a.testCode),
        );
        const mergedAlerts = [...criticalFallbacks, ...parsed.alerts].slice(0, 8);
        finalBody = {
          overallStatus: mergedAlerts.some((a) => a.severity === 'CRITICAL')
            ? 'HOLD'
            : parsed.overallStatus,
          summary: parsed.summary,
          alerts: mergedAlerts,
        };
      } else {
        finalProvider = 'RULE_ENGINE';
        finalModel = 'local-rules-v1';
      }
    }

    try {
      await this.auditService.log(
        userId,
        'AI_PRE_QC_CHECK',
        'Order',
        orderId,
        null,
        {
          provider: finalProvider,
          model: finalModel,
          overallStatus: finalBody.overallStatus,
          alertCount: finalBody.alerts.length,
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
    };
  }
}
