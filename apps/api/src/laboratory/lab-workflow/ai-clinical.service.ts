import { Injectable, Logger } from '@nestjs/common';
import {
  buildClinicalInterpretationDraft,
  ClinicalDeltaInput,
  ClinicalDetailInput,
} from './clinical-interpretation.helper';

export interface AiClinicalInput {
  ageYears: number | null;
  gender: string | null;
  details: ClinicalDetailInput[];
  deltas: ClinicalDeltaInput[];
}

export interface AiClinicalResult {
  provider: 'GROK_LLM' | 'RULE_ENGINE';
  model: string;
  draft: string;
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

@Injectable()
export class AiClinicalService {
  private readonly logger = new Logger(AiClinicalService.name);

  async generateInterpretation(input: AiClinicalInput): Promise<AiClinicalResult> {
    const ruleResult = buildClinicalInterpretationDraft(
      input.details,
      input.deltas,
    );

    const apiKey = (
      process.env.GROK_API_KEY ||
      process.env.LLM_API_KEY ||
      ''
    ).trim();

    if (!apiKey) {
      return {
        provider: 'RULE_ENGINE',
        model: 'local-rules-v1',
        ...ruleResult,
      };
    }

    const apiUrl = (
      process.env.LLM_API_URL || 'https://api.x.ai/v1/chat/completions'
    ).trim();
    const model = (process.env.LLM_MODEL || 'grok-3-mini').trim();
    const userPrompt = buildAnonymizedClinicalPrompt(input);

    try {
      const res = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0.2,
          max_tokens: 450,
          messages: [
            {
              role: 'system',
              content:
                'Anda adalah asisten klinis Dokter Spesialis Patologi Klinik di Indonesia. ' +
                'Susun ringkasan interpretasi laboratorium yang singkat (3-5 kalimat), objektif, berbahasa Indonesia medis baku, ' +
                'menyoroti nilai kritis/abnormal, korelasi antar parameter, dan perubahan Delta Check bila ada. ' +
                'Jangan menegakkan diagnosis definitif; gunakan frasa "disarankan korelasi klinis". ' +
                'Akhiri dengan "[Draft AI — mohon verifikasi Dokter PK sebelum validasi akhir]".',
            },
            {
              role: 'user',
              content: userPrompt,
            },
          ],
        }),
        signal: AbortSignal.timeout(8000),
      });

      if (!res.ok) {
        throw new Error(`LLM HTTP ${res.status}`);
      }

      const json = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = json.choices?.[0]?.message?.content?.trim();
      if (!content) {
        throw new Error('LLM returned empty content');
      }

      return {
        provider: 'GROK_LLM',
        model,
        draft: content,
        summary: ruleResult.summary,
      };
    } catch (err: any) {
      this.logger.warn(
        `Grok/LLM fallback ke rule engine: ${err?.message || 'unknown error'}`,
      );
      return {
        provider: 'RULE_ENGINE',
        model: 'local-rules-v1',
        ...ruleResult,
      };
    }
  }
}
