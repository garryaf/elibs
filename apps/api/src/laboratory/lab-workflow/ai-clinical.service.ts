import { Injectable, Logger } from '@nestjs/common';
import {
  buildClinicalInterpretationDraft,
  ClinicalDeltaInput,
  ClinicalDetailInput,
} from './clinical-interpretation.helper';
import {
  AnonymizedClinicalMemory,
  enforceClinicalSafetyOutput,
  enforcePdpEgressGuardrail,
  PdpForbiddenContext,
} from './pdp-guardrail';

export type AiProviderName =
  | 'GROQ_LLM'
  | 'OPENROUTER_FREE'
  | 'OPENROUTER_PAID'
  | 'RULE_ENGINE';

export interface AiClinicalInput {
  orderId?: string;
  ageYears: number | null;
  gender: string | null;
  details: ClinicalDetailInput[];
  deltas: ClinicalDeltaInput[];
  forbiddenPii?: PdpForbiddenContext;
}

export interface AiClinicalResult {
  provider: AiProviderName;
  model: string;
  draft: string;
  pdpGuarded: boolean;
  cached?: boolean;
  fallbackChain?: string[];
  summary: {
    total: number;
    criticalCount: number;
    abnormalCount: number;
    deltaAlertCount: number;
  };
}

export function buildAnonymizedClinicalPrompt(input: AiClinicalInput): string {
  const demog = [
    input.ageYears !== null ? `Usia: ${input.ageYears} tahun` : null,
    input.gender ? `Jenis Kelamin: ${input.gender}` : null,
  ]
    .filter(Boolean)
    .join(', ');

  const resultLines = input.details.map((d) => {
    const unit = d.unit ? ` ${d.unit}` : '';
    const flag = d.flag ? ` [${d.flag}]` : '';
    return `- ${d.testName} (${d.testCode}): ${d.resultValue ?? '-'}${unit}${flag}`;
  });

  const deltaLines = input.deltas
    .filter((d) => d.thresholdExceeded)
    .map((d) => {
      const pct =
        d.percentageChange !== null
          ? `${d.percentageChange > 0 ? '+' : ''}${d.percentageChange.toFixed(1)}%`
          : 'signifikan';
      return `- ${d.testName}: ${d.previousValue ?? '-'} -> ${d.currentValue ?? '-'} (${pct})`;
    });

  return [
    demog ? `Profil Pasien (teranonimkan): ${demog}` : 'Profil Pasien: -',
    '',
    'Hasil Pemeriksaan:',
    ...resultLines,
    ...(deltaLines.length > 0
      ? ['', 'Delta Check Signifikan:', ...deltaLines]
      : []),
  ].join('\n');
}

const SYSTEM_PROMPT =
  'Anda adalah asisten klinis Dokter Spesialis Patologi Klinik di Indonesia. ' +
  'Susun ringkasan interpretasi laboratorium yang singkat (3-5 kalimat), objektif, berbahasa Indonesia medis baku, ' +
  'menyoroti nilai kritis/abnormal, korelasi antar parameter, dan perubahan Delta Check bila ada. ' +
  'Jangan menegakkan diagnosis definitif; gunakan frasa "disarankan korelasi klinis". ' +
  'Akhiri dengan "[Draft AI — mohon verifikasi Dokter PK sebelum validasi akhir]".';

@Injectable()
export class AiClinicalService {
  private readonly logger = new Logger(AiClinicalService.name);
  private readonly memory = new AnonymizedClinicalMemory();

  private async callChatCompletion(params: {
    apiUrl: string;
    apiKey: string;
    model: string;
    prompt: string;
    extraHeaders?: Record<string, string>;
  }): Promise<string> {
    const res = await fetch(params.apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.apiKey}`,
        ...(params.extraHeaders || {}),
      },
      body: JSON.stringify({
        model: params.model,
        temperature: 0.2,
        max_tokens: 450,
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: params.prompt },
        ],
      }),
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }

    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = json.choices?.[0]?.message?.content?.trim();
    if (!content) {
      throw new Error('Empty LLM response');
    }
    return content;
  }

  async generateInterpretation(input: AiClinicalInput): Promise<AiClinicalResult> {
    const ruleResult = buildClinicalInterpretationDraft(
      input.details,
      input.deltas,
    );

    const rawPrompt = buildAnonymizedClinicalPrompt(input);
    const pdpReport = enforcePdpEgressGuardrail(rawPrompt, input.forbiddenPii);

    // If UU PDP guardrail fails hard, block external egress and fall back locally
    if (!pdpReport.passed) {
      this.logger.error(
        `UU PDP Guardrail memblokir pengiriman ke LLM eksternal: ${pdpReport.violations.join(', ')}`,
      );
      return {
        provider: 'RULE_ENGINE',
        model: 'local-rules-v1',
        pdpGuarded: true,
        fallbackChain: ['PDP_BLOCKED -> RULE_ENGINE'],
        ...ruleResult,
      };
    }

    const memKey = input.orderId
      ? this.memory.buildKey(input.orderId, pdpReport.promptHash)
      : null;
    if (memKey) {
      const cached = this.memory.get<AiClinicalResult>(memKey);
      if (cached) {
        return { ...cached, cached: true };
      }
    }

    const fallbackChain: string[] = [];

    // Tier 1: Groq LLM
    const groqKey = (process.env.GROQ_API_KEY || '').trim();
    if (groqKey) {
      const groqUrl = (
        process.env.GROQ_API_URL ||
        process.env.LLM_API_URL ||
        'https://api.groq.com/openai/v1/chat/completions'
      ).trim();
      const groqModel = (
        process.env.GROQ_MODEL ||
        process.env.LLM_MODEL ||
        'llama-3.3-70b-versatile'
      ).trim();

      try {
        const content = await this.callChatCompletion({
          apiUrl: groqUrl,
          apiKey: groqKey,
          model: groqModel,
          prompt: pdpReport.sanitizedPrompt,
        });
        const result: AiClinicalResult = {
          provider: 'GROQ_LLM',
          model: groqModel,
          draft: enforceClinicalSafetyOutput(content),
          pdpGuarded: true,
          fallbackChain,
          summary: ruleResult.summary,
        };
        if (memKey) this.memory.set(memKey, result);
        return result;
      } catch (err: any) {
        fallbackChain.push(`GROQ_LLM(${err?.message || 'err'})`);
        this.logger.warn(`Tier 1 Groq gagal (${err?.message}), lanjut Tier 2...`);
      }
    }

    // Tier 2 & 3: OpenRouter Free -> OpenRouter Paid (on error / 422 / 429)
    const openRouterKey = (process.env.OPENROUTER_API_KEY || '').trim();
    if (openRouterKey) {
      const orUrl = (
        process.env.OPENROUTER_API_URL ||
        'https://openrouter.ai/api/v1/chat/completions'
      ).trim();
      const orHeaders = {
        'HTTP-Referer': process.env.FRONTEND_URL || 'https://elab.siikasep.web.id',
        'X-Title': 'eLIS Clinical Draft Assistant',
      };

      // Tier 2: OpenRouter Free
      const freeModel = (
        process.env.OPENROUTER_FREE_MODEL || 'openrouter/free'
      ).trim();
      try {
        const content = await this.callChatCompletion({
          apiUrl: orUrl,
          apiKey: openRouterKey,
          model: freeModel,
          prompt: pdpReport.sanitizedPrompt,
          extraHeaders: orHeaders,
        });
        const result: AiClinicalResult = {
          provider: 'OPENROUTER_FREE',
          model: freeModel,
          draft: enforceClinicalSafetyOutput(content),
          pdpGuarded: true,
          fallbackChain,
          summary: ruleResult.summary,
        };
        if (memKey) this.memory.set(memKey, result);
        return result;
      } catch (err: any) {
        fallbackChain.push(`OPENROUTER_FREE(${err?.message || 'err'})`);
        this.logger.warn(
          `Tier 2 OpenRouter Free gagal (${err?.message}), lanjut Tier 3 Paid...`,
        );
      }

      // Tier 3: OpenRouter Paid (fallback on 422 / 429 / error)
      if (process.env.OPENROUTER_PAID_ENABLED !== 'false') {
        const paidModel = (
          process.env.OPENROUTER_PAID_MODEL || 'openai/gpt-4o-mini'
        ).trim();
        try {
          const content = await this.callChatCompletion({
            apiUrl: orUrl,
            apiKey: openRouterKey,
            model: paidModel,
            prompt: pdpReport.sanitizedPrompt,
            extraHeaders: orHeaders,
          });
          const result: AiClinicalResult = {
            provider: 'OPENROUTER_PAID',
            model: paidModel,
            draft: enforceClinicalSafetyOutput(content),
            pdpGuarded: true,
            fallbackChain,
            summary: ruleResult.summary,
          };
          if (memKey) this.memory.set(memKey, result);
          return result;
        } catch (err: any) {
          fallbackChain.push(`OPENROUTER_PAID(${err?.message || 'err'})`);
          this.logger.warn(
            `Tier 3 OpenRouter Paid gagal (${err?.message}), fallback ke Rule Engine lokal`,
          );
        }
      }
    }

    // Tier 4: Local Rule-Based Engine (always succeeds)
    return {
      provider: 'RULE_ENGINE',
      model: 'local-rules-v1',
      pdpGuarded: true,
      fallbackChain,
      ...ruleResult,
    };
  }
}
