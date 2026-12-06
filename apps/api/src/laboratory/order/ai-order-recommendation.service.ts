import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { LlmGatewayService, LlmProvider } from '../../common/ai/llm-gateway.service';
import { OrderRecommendationDto } from './dto/order-recommendation.dto';

export type OrderRecommendationType = 'BUNDLE_SAVING' | 'COMPLETENESS';

export interface OrderRecommendationItem {
  type: OrderRecommendationType;
  targetKind: 'PANEL' | 'TEST';
  panelId?: string;
  testId?: string;
  title: string;
  reason: string;
  price: number;
  estimatedSaving?: number;
  replaceTestIds?: string[];
}

export interface OrderRecommendationResult {
  provider: LlmProvider;
  model: string;
  pdpGuarded: boolean;
  cached?: boolean;
  fallbackChain: string[];
  recommendations: OrderRecommendationItem[];
}

interface CatalogTest {
  id: string;
  code: string;
  name: string;
  categoryName: string;
  price: number;
}

interface CatalogPanel {
  id: string;
  name: string;
  description: string | null;
  netPrice: number;
  testIds: string[];
  testNames: string[];
}

const ORDER_RECOMMENDATION_SYSTEM_PROMPT = `Anda adalah Asisten Bundling & Kelengkapan Pemeriksaan eLIS untuk petugas Pendaftaran/Kasir.
ATURAN DOMAIN KETAT:
1. Tugas Anda HANYA menyarankan:
   - "BUNDLE_SAVING": upgrade tes individual ke Paket Pemeriksaan yang lebih hemat/bernilai.
   - "COMPLETENESS": tambahan tes/paket relevan agar profil pemeriksaan lengkap.
2. DILARANG memberikan diagnosis medis, interpretasi penyakit, atau saran pengobatan.
3. HANYA gunakan panelId atau testId yang persis tercantum di katalog. JANGAN mengarang ID atau harga.
4. Balas HANYA dengan JSON valid tanpa markdown tambahan:
{"recommendations":[{"type":"BUNDLE_SAVING|COMPLETENESS","targetKind":"PANEL|TEST","panelId":"uuid-jika-panel","testId":"uuid-jika-tes","reason":"alasan singkat bahasa Indonesia max 18 kata"}]}
Maksimal 4 rekomendasi.`;

const COMPLEMENT_PAIR_RULES: Array<{
  trigger: RegExp;
  suggest: RegExp;
  reason: string;
}> = [
  {
    trigger: /\b(gdp|glukosa\s*puasa|fasting\s*glucose)\b/i,
    suggest: /\b(hba1c|a1c)\b/i,
    reason: 'Melengkapi evaluasi kontrol gula darah 3 bulan terakhir (HbA1c).',
  },
  {
    trigger: /\b(hba1c|a1c)\b/i,
    suggest: /\b(gdp|glukosa\s*puasa|fasting\s*glucose)\b/i,
    reason: 'Melengkapi profil glukosa dengan kadar gula darah puasa saat ini.',
  },
  {
    trigger: /\b(sgot|ast)\b/i,
    suggest: /\b(sgpt|alt)\b/i,
    reason: 'SGOT umumnya diperiksa berpasangan dengan SGPT untuk evaluasi fungsi hati.',
  },
  {
    trigger: /\b(sgpt|alt)\b/i,
    suggest: /\b(sgot|ast)\b/i,
    reason: 'SGPT umumnya diperiksa berpasangan dengan SGOT untuk evaluasi fungsi hati.',
  },
  {
    trigger: /\b(ureum|urea|bun)\b/i,
    suggest: /\b(kreatinin|creatinine)\b/i,
    reason: 'Ureum dan Kreatinin saling melengkapi untuk skrining fungsi ginjal.',
  },
  {
    trigger: /\b(kreatinin|creatinine)\b/i,
    suggest: /\b(ureum|urea|bun)\b/i,
    reason: 'Kreatinin dan Ureum saling melengkapi untuk skrining fungsi ginjal.',
  },
  {
    trigger: /\b(kolesterol\s*total|total\s*cholesterol)\b/i,
    suggest: /\b(trigliserida|triglyceride|ldl|hdl)\b/i,
    reason: 'Melengkapi profil lipid agar risiko kardiovaskular terbaca utuh.',
  },
  {
    trigger: /\b(tsh|tshs)\b/i,
    suggest: /\b(ft4|free\s*t4)\b/i,
    reason: 'TSH berpasangan dengan Free T4 untuk evaluasi fungsi tiroid lengkap.',
  },
];

@Injectable()
export class AiOrderRecommendationService {
  private readonly logger = new Logger(AiOrderRecommendationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly llmGateway: LlmGatewayService,
    private readonly auditService: AuditService,
  ) {}

  /**
   * 1. Context Builder: Pulls ONLY active non-PII catalog data & selected test/panel IDs.
   */
  private async loadCatalogContext() {
    const [rawTests, rawPanels] = await Promise.all([
      this.prisma.testMaster.findMany({
        where: { isActive: true, deletedAt: null },
        select: {
          id: true,
          code: true,
          name: true,
          price: true,
          category: { select: { name: true } },
        },
        orderBy: { name: 'asc' },
      }),
      this.prisma.panel.findMany({
        where: { isActive: true, deletedAt: null },
        select: {
          id: true,
          name: true,
          description: true,
          price: true,
          discount: true,
          panelTests: {
            select: {
              testId: true,
              test: { select: { id: true, name: true, isActive: true, deletedAt: true } },
            },
          },
        },
        orderBy: { name: 'asc' },
      }),
    ]);

    const tests: CatalogTest[] = rawTests.map((t) => ({
      id: t.id,
      code: t.code,
      name: t.name,
      categoryName: t.category?.name ?? 'Umum',
      price: Number(t.price),
    }));

    const panels: CatalogPanel[] = rawPanels.map((p) => {
      const basePrice = Number(p.price);
      const discountPct = Number(p.discount ?? 0);
      const netPrice = Math.round(basePrice * (1 - discountPct / 100));
      const activePanelTests = p.panelTests.filter(
        (pt) => pt.test && pt.test.isActive && !pt.test.deletedAt,
      );
      return {
        id: p.id,
        name: p.name,
        description: p.description,
        netPrice,
        testIds: activePanelTests.map((pt) => pt.testId),
        testNames: activePanelTests.map((pt) => pt.test.name),
      };
    });

    return {
      tests,
      panels,
      testMap: new Map(tests.map((t) => [t.id, t])),
      panelMap: new Map(panels.map((p) => [p.id, p])),
    };
  }

  /**
   * 4. Domain Rule Fallback: Deterministic bundle savings & completeness pairs.
   */
  buildDeterministicRecommendations(
    selectedTestIds: string[],
    selectedPanelIds: string[],
    tests: CatalogTest[],
    panels: CatalogPanel[],
  ): OrderRecommendationItem[] {
    const selectedTestSet = new Set(selectedTestIds);
    const selectedPanelSet = new Set(selectedPanelIds);
    const testMap = new Map(tests.map((t) => [t.id, t]));
    const coveredBySelectedPanels = new Set<string>();
    for (const pid of selectedPanelIds) {
      const panel = panels.find((p) => p.id === pid);
      panel?.testIds.forEach((tid) => coveredBySelectedPanels.add(tid));
    }

    const recommendations: OrderRecommendationItem[] = [];

    // A. Bundle saving: >= 2 selected individual tests belong to an unselected panel
    for (const panel of panels) {
      if (selectedPanelSet.has(panel.id) || panel.testIds.length < 2) continue;

      const matchedIds = panel.testIds.filter((tid) => selectedTestSet.has(tid));
      if (matchedIds.length < 2) continue;

      const matchedSum = matchedIds.reduce(
        (sum, tid) => sum + (testMap.get(tid)?.price ?? 0),
        0,
      );
      const saving = matchedSum - panel.netPrice;
      const extraCount = panel.testIds.length - matchedIds.length;

      if (saving > 0) {
        recommendations.push({
          type: 'BUNDLE_SAVING',
          targetKind: 'PANEL',
          panelId: panel.id,
          title: `Upgrade ke ${panel.name}`,
          reason: `Menggantikan ${matchedIds.length} tes terpilih${extraCount > 0 ? ` + ${extraCount} tes tambahan` : ''} dengan harga lebih hemat.`,
          price: panel.netPrice,
          estimatedSaving: saving,
          replaceTestIds: matchedIds,
        });
      } else if (extraCount > 0 && panel.netPrice <= matchedSum * 1.15) {
        recommendations.push({
          type: 'BUNDLE_SAVING',
          targetKind: 'PANEL',
          panelId: panel.id,
          title: `Lengkapi dengan ${panel.name}`,
          reason: `Sudah memilih ${matchedIds.length} dari ${panel.testIds.length} tes paket; tambah ${extraCount} tes dengan selisih minimal.`,
          price: panel.netPrice,
          replaceTestIds: matchedIds,
        });
      }
    }

    // B. Completeness: standard clinical pair rules against active catalog
    const allActiveSelectedIds = new Set([
      ...selectedTestIds,
      ...coveredBySelectedPanels,
    ]);
    const suggestedTestIds = new Set<string>();

    for (const tid of allActiveSelectedIds) {
      const test = testMap.get(tid);
      if (!test) continue;
      const label = `${test.code} ${test.name}`;

      for (const rule of COMPLEMENT_PAIR_RULES) {
        if (!rule.trigger.test(label)) continue;
        const candidate = tests.find(
          (c) =>
            !allActiveSelectedIds.has(c.id) &&
            !suggestedTestIds.has(c.id) &&
            rule.suggest.test(`${c.code} ${c.name}`),
        );
        if (candidate) {
          suggestedTestIds.add(candidate.id);
          recommendations.push({
            type: 'COMPLETENESS',
            targetKind: 'TEST',
            testId: candidate.id,
            title: `Tambah ${candidate.name}`,
            reason: rule.reason,
            price: candidate.price,
          });
        }
      }
    }

    return recommendations
      .sort((a, b) => (b.estimatedSaving ?? 0) - (a.estimatedSaving ?? 0))
      .slice(0, 4);
  }

  private buildAnonymizedPrompt(
    dto: OrderRecommendationDto,
    selectedTests: CatalogTest[],
    selectedPanels: CatalogPanel[],
    allTests: CatalogTest[],
    allPanels: CatalogPanel[],
  ): string {
    const demographics = [
      dto.ageYears !== undefined ? `Usia=${dto.ageYears}th` : null,
      dto.gender ? `Gender=${dto.gender}` : null,
    ]
      .filter(Boolean)
      .join(', ');

    const selectedSummary = [
      selectedPanels.length > 0
        ? `Paket terpilih: ${selectedPanels.map((p) => `${p.id}:${p.name}(Rp${p.netPrice})`).join('; ')}`
        : null,
      selectedTests.length > 0
        ? `Tes terpilih: ${selectedTests.map((t) => `${t.id}:${t.code} ${t.name}[${t.categoryName}](Rp${t.price})`).join('; ')}`
        : null,
    ]
      .filter(Boolean)
      .join('\n');

    const panelCatalog = allPanels
      .slice(0, 25)
      .map(
        (p) =>
          `${p.id}|${p.name}|Rp${p.netPrice}|isi:[${p.testNames.slice(0, 6).join(',')}]`,
      )
      .join('\n');

    const selectedCategories = new Set(selectedTests.map((t) => t.categoryName));
    const relevantTests = allTests
      .filter(
        (t) =>
          !dto.testIds.includes(t.id) &&
          (selectedCategories.size === 0 || selectedCategories.has(t.categoryName)),
      )
      .slice(0, 35)
      .map((t) => `${t.id}|${t.code}|${t.name}|${t.categoryName}|Rp${t.price}`)
      .join('\n');

    return [
      demographics ? `Demografi Anonim: ${demographics}` : 'Demografi Anonim: tidak spesifik',
      selectedSummary,
      `Katalog Paket Aktif:\n${panelCatalog || '(kosong)'}`,
      `Kandidat Tes Pelengkap:\n${relevantTests || '(kosong)'}`,
    ].join('\n\n');
  }

  /**
   * 3. Structured Output / Validator: strips hallucinated IDs and computes exact DB prices.
   */
  parseAndValidateLlmOutput(
    rawContent: string,
    selectedTestIds: string[],
    selectedPanelIds: string[],
    testMap: Map<string, CatalogTest>,
    panelMap: Map<string, CatalogPanel>,
  ): OrderRecommendationItem[] {
    const jsonMatch = rawContent.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return [];

    let parsed: { recommendations?: Array<Record<string, unknown>> };
    try {
      parsed = JSON.parse(jsonMatch[0]);
    } catch {
      return [];
    }
    if (!Array.isArray(parsed?.recommendations)) return [];

    const selectedTestSet = new Set(selectedTestIds);
    const selectedPanelSet = new Set(selectedPanelIds);
    const seenKeys = new Set<string>();
    const validated: OrderRecommendationItem[] = [];

    for (const item of parsed.recommendations) {
      const type: OrderRecommendationType =
        item.type === 'BUNDLE_SAVING' ? 'BUNDLE_SAVING' : 'COMPLETENESS';
      const targetKind = item.targetKind === 'PANEL' ? 'PANEL' : 'TEST';
      const reason =
        typeof item.reason === 'string' && item.reason.trim().length > 0
          ? item.reason.trim().slice(0, 180)
          : 'Rekomendasi kelengkapan profil pemeriksaan.';

      if (targetKind === 'PANEL' && typeof item.panelId === 'string') {
        const panel = panelMap.get(item.panelId);
        if (!panel || selectedPanelSet.has(panel.id)) continue;
        const key = `PANEL:${panel.id}`;
        if (seenKeys.has(key)) continue;
        seenKeys.add(key);

        const matchedIds = panel.testIds.filter((tid) => selectedTestSet.has(tid));
        const matchedSum = matchedIds.reduce(
          (sum, tid) => sum + (testMap.get(tid)?.price ?? 0),
          0,
        );
        const saving = matchedSum - panel.netPrice;

        validated.push({
          type,
          targetKind: 'PANEL',
          panelId: panel.id,
          title:
            type === 'BUNDLE_SAVING'
              ? `Upgrade ke ${panel.name}`
              : `Tambah Paket ${panel.name}`,
          reason,
          price: panel.netPrice,
          estimatedSaving: saving > 0 ? saving : undefined,
          replaceTestIds: matchedIds.length > 0 ? matchedIds : undefined,
        });
      } else if (targetKind === 'TEST' && typeof item.testId === 'string') {
        const test = testMap.get(item.testId);
        if (!test || selectedTestSet.has(test.id)) continue;
        const key = `TEST:${test.id}`;
        if (seenKeys.has(key)) continue;
        seenKeys.add(key);

        validated.push({
          type: 'COMPLETENESS',
          targetKind: 'TEST',
          testId: test.id,
          title: `Tambah ${test.name}`,
          reason,
          price: test.price,
        });
      }

      if (validated.length >= 4) break;
    }

    return validated;
  }

  async recommend(
    dto: OrderRecommendationDto,
    userId: string,
  ): Promise<OrderRecommendationResult> {
    const selectedPanelIds = dto.panelIds ?? [];
    if (dto.testIds.length === 0 && selectedPanelIds.length === 0) {
      return {
        provider: 'RULE_ENGINE',
        model: 'local-rules-v1',
        pdpGuarded: true,
        fallbackChain: [],
        recommendations: [],
      };
    }

    const { tests, panels, testMap, panelMap } = await this.loadCatalogContext();
    const deterministic = this.buildDeterministicRecommendations(
      dto.testIds,
      selectedPanelIds,
      tests,
      panels,
    );

    const selectedTests = dto.testIds
      .map((id) => testMap.get(id))
      .filter((t): t is CatalogTest => Boolean(t));
    const selectedPanels = selectedPanelIds
      .map((id) => panelMap.get(id))
      .filter((p): p is CatalogPanel => Boolean(p));

    const userPrompt = this.buildAnonymizedPrompt(
      dto,
      selectedTests,
      selectedPanels,
      tests,
      panels,
    );

    const llmRes = await this.llmGateway.complete({
      systemPrompt: ORDER_RECOMMENDATION_SYSTEM_PROMPT,
      userPrompt,
      cacheNamespace: 'order-rec',
      cacheScopeId: [...dto.testIds].sort().join(',') || 'panels',
      temperature: 0.15,
      maxTokens: 450,
      title: 'eLIS Order Panel Recommendation Assistant',
    });

    let recommendations = deterministic;
    let finalProvider = llmRes.provider;
    let finalModel = llmRes.model;

    if (llmRes.content) {
      const llmValidated = this.parseAndValidateLlmOutput(
        llmRes.content,
        dto.testIds,
        selectedPanelIds,
        testMap,
        panelMap,
      );
      if (llmValidated.length > 0) {
        // Ensure deterministic bundle savings are never dropped by LLM
        const existingKeys = new Set(
          llmValidated.map((r) => `${r.targetKind}:${r.panelId ?? r.testId}`),
        );
        const merged = [
          ...deterministic.filter(
            (d) =>
              d.type === 'BUNDLE_SAVING' &&
              !existingKeys.has(`${d.targetKind}:${d.panelId ?? d.testId}`),
          ),
          ...llmValidated,
        ].slice(0, 4);
        recommendations = merged;
      } else {
        finalProvider = 'RULE_ENGINE';
        finalModel = 'local-rules-v1';
      }
    }

    // 5. Audit log (no PII)
    try {
      await this.auditService.log(
        userId,
        'AI_ORDER_RECOMMENDATION',
        'Order',
        'preview',
        null,
        {
          provider: finalProvider,
          model: finalModel,
          selectedTestCount: dto.testIds.length,
          selectedPanelCount: selectedPanelIds.length,
          recommendationCount: recommendations.length,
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
      recommendations,
    };
  }
}
