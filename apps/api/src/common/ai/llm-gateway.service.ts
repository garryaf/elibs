import { Injectable, Logger } from '@nestjs/common';
import {
  AnonymizedClinicalMemory,
  enforcePdpEgressGuardrail,
  PdpForbiddenContext,
} from '../../laboratory/lab-workflow/pdp-guardrail';

export type LlmProvider =
  | 'GROQ_LLM'
  | 'OPENROUTER_FREE'
  | 'OPENROUTER_PAID'
  | 'RULE_ENGINE';

export interface LlmGatewayRequest {
  systemPrompt: string;
  userPrompt: string;
  forbiddenPii?: PdpForbiddenContext;
  cacheNamespace?: string;
  cacheScopeId?: string;
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
  title?: string;
}

export interface LlmGatewayResponse {
  provider: LlmProvider;
  model: string;
  content: string | null;
  pdpGuarded: boolean;
  cached?: boolean;
  fallbackChain: string[];
}

/**
 * Shared LLM Gateway across all per-menu Agent Harnesses.
 * Handles UU PDP PII scrubbing, in-memory TTL caching, and
 * Groq -> OpenRouter Free -> OpenRouter Paid fallback chain.
 */
@Injectable()
export class LlmGatewayService {
  private readonly logger = new Logger(LlmGatewayService.name);
  private readonly memory = new AnonymizedClinicalMemory();

  private async callChatCompletion(params: {
    apiUrl: string;
    apiKey: string;
    model: string;
    systemPrompt: string;
    userPrompt: string;
    temperature: number;
    maxTokens: number;
    timeoutMs: number;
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
        temperature: params.temperature,
        max_tokens: params.maxTokens,
        messages: [
          { role: 'system', content: params.systemPrompt },
          { role: 'user', content: params.userPrompt },
        ],
      }),
      signal: AbortSignal.timeout(params.timeoutMs),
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

  async complete(req: LlmGatewayRequest): Promise<LlmGatewayResponse> {
    const pdpReport = enforcePdpEgressGuardrail(
      req.userPrompt,
      req.forbiddenPii,
    );

    if (!pdpReport.passed) {
      this.logger.error(
        `UU PDP Guardrail blocked external LLM egress: ${pdpReport.violations.join(', ')}`,
      );
      return {
        provider: 'RULE_ENGINE',
        model: 'local-rules-v1',
        content: null,
        pdpGuarded: true,
        fallbackChain: ['PDP_BLOCKED -> RULE_ENGINE'],
      };
    }

    const memKey =
      req.cacheNamespace && req.cacheScopeId
        ? this.memory.buildKey(
            `${req.cacheNamespace}:${req.cacheScopeId}`,
            pdpReport.promptHash,
          )
        : null;

    if (memKey) {
      const cached = this.memory.get<LlmGatewayResponse>(memKey);
      if (cached) {
        return { ...cached, cached: true };
      }
    }

    const temperature = req.temperature ?? 0.2;
    const maxTokens = req.maxTokens ?? 450;
    const timeoutMs = req.timeoutMs ?? 8000;
    const fallbackChain: string[] = [];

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
          systemPrompt: req.systemPrompt,
          userPrompt: pdpReport.sanitizedPrompt,
          temperature,
          maxTokens,
          timeoutMs,
        });
        const result: LlmGatewayResponse = {
          provider: 'GROQ_LLM',
          model: groqModel,
          content,
          pdpGuarded: true,
          fallbackChain,
        };
        if (memKey) this.memory.set(memKey, result);
        return result;
      } catch (err: any) {
        fallbackChain.push(`GROQ_LLM(${err?.message || 'err'})`);
        this.logger.warn(
          `Tier 1 Groq failed (${err?.message}), trying Tier 2...`,
        );
      }
    }

    const openRouterKey = (process.env.OPENROUTER_API_KEY || '').trim();
    if (openRouterKey) {
      const orUrl = (
        process.env.OPENROUTER_API_URL ||
        'https://openrouter.ai/api/v1/chat/completions'
      ).trim();
      const orHeaders = {
        'HTTP-Referer':
          process.env.FRONTEND_URL || 'https://elab.siikasep.web.id',
        'X-Title': req.title || 'eLIS AI Assistant',
      };

      const freeModel = (
        process.env.OPENROUTER_FREE_MODEL || 'openrouter/free'
      ).trim();
      try {
        const content = await this.callChatCompletion({
          apiUrl: orUrl,
          apiKey: openRouterKey,
          model: freeModel,
          systemPrompt: req.systemPrompt,
          userPrompt: pdpReport.sanitizedPrompt,
          temperature,
          maxTokens,
          timeoutMs,
          extraHeaders: orHeaders,
        });
        const result: LlmGatewayResponse = {
          provider: 'OPENROUTER_FREE',
          model: freeModel,
          content,
          pdpGuarded: true,
          fallbackChain,
        };
        if (memKey) this.memory.set(memKey, result);
        return result;
      } catch (err: any) {
        fallbackChain.push(`OPENROUTER_FREE(${err?.message || 'err'})`);
        this.logger.warn(
          `Tier 2 OpenRouter Free failed (${err?.message}), trying Tier 3...`,
        );
      }

      if (process.env.OPENROUTER_PAID_ENABLED !== 'false') {
        const paidModel = (
          process.env.OPENROUTER_PAID_MODEL || 'openai/gpt-4o-mini'
        ).trim();
        try {
          const content = await this.callChatCompletion({
            apiUrl: orUrl,
            apiKey: openRouterKey,
            model: paidModel,
            systemPrompt: req.systemPrompt,
            userPrompt: pdpReport.sanitizedPrompt,
            temperature,
            maxTokens,
            timeoutMs,
            extraHeaders: orHeaders,
          });
          const result: LlmGatewayResponse = {
            provider: 'OPENROUTER_PAID',
            model: paidModel,
            content,
            pdpGuarded: true,
            fallbackChain,
          };
          if (memKey) this.memory.set(memKey, result);
          return result;
        } catch (err: any) {
          fallbackChain.push(`OPENROUTER_PAID(${err?.message || 'err'})`);
          this.logger.warn(
            `Tier 3 OpenRouter Paid failed (${err?.message}), falling back to local Rule Engine`,
          );
        }
      }
    }

    return {
      provider: 'RULE_ENGINE',
      model: 'local-rules-v1',
      content: null,
      pdpGuarded: true,
      fallbackChain,
    };
  }
}
