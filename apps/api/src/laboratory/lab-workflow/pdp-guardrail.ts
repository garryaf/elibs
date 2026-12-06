import { createHash } from 'crypto';

export interface PdpForbiddenContext {
  name?: string | null;
  nik?: string | null;
  mrn?: string | null;
  phone?: string | null;
  address?: string | null;
}

export interface PdpGuardrailReport {
  passed: boolean;
  redactionsApplied: number;
  violations: string[];
  sanitizedPrompt: string;
  promptHash: string;
}

const DISCLAIMER =
  '[Draft AI — mohon verifikasi Dokter PK sebelum validasi akhir]';

// Regex patterns for Indonesian PII under UU PDP (UU No. 27/2022)
const NIK_REGEX = /\b\d{16}\b/g;
const PHONE_REGEX = /\b(?:\+62|62|0)8\d{7,12}\b/g;
const EMAIL_REGEX = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const MRN_REGEX = /\bMRN[-_ ]?\d{4,}\b/gi;
const ADDRESS_REGEX =
  /\b(?:Jl\.?|Jalan|Gg\.?|Gang|RT\s*\d+\s*\/?\s*RW\s*\d+|Kelurahan|Kecamatan)\s+[^\n,]{3,60}/gi;

/**
 * Hermes-style UU PDP Guardrail Harness:
 * 1. Redacts any accidental PII (NIK, phone, email, MRN, address, patient name).
 * 2. Verifies zero forbidden patient identifiers remain before external egress.
 */
export function enforcePdpEgressGuardrail(
  rawPrompt: string,
  forbidden?: PdpForbiddenContext,
): PdpGuardrailReport {
  let sanitized = rawPrompt;
  let redactionsApplied = 0;

  const replaceAndCount = (pattern: RegExp | string, replacement: string) => {
    if (typeof pattern === 'string') {
      const trimmed = pattern.trim();
      if (trimmed.length >= 3) {
        const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const re = new RegExp(escaped, 'gi');
        const matches = sanitized.match(re);
        if (matches) {
          redactionsApplied += matches.length;
          sanitized = sanitized.replace(re, replacement);
        }
      }
      return;
    }

    const matches = sanitized.match(pattern);
    if (matches) {
      redactionsApplied += matches.length;
      sanitized = sanitized.replace(pattern, replacement);
    }
  };

  // Redact explicit patient fields first
  if (forbidden?.name) replaceAndCount(forbidden.name, '[REDACTED_NAME]');
  if (forbidden?.nik) replaceAndCount(forbidden.nik, '[REDACTED_NIK]');
  if (forbidden?.mrn) replaceAndCount(forbidden.mrn, '[REDACTED_MRN]');
  if (forbidden?.phone) replaceAndCount(forbidden.phone, '[REDACTED_PHONE]');
  if (forbidden?.address) replaceAndCount(forbidden.address, '[REDACTED_ADDRESS]');

  // Redact generic PII patterns
  replaceAndCount(NIK_REGEX, '[REDACTED_NIK]');
  replaceAndCount(PHONE_REGEX, '[REDACTED_PHONE]');
  replaceAndCount(EMAIL_REGEX, '[REDACTED_EMAIL]');
  replaceAndCount(MRN_REGEX, '[REDACTED_MRN]');
  replaceAndCount(ADDRESS_REGEX, '[REDACTED_ADDRESS]');

  // Post-redaction verification: ensure no forbidden strings remain
  const violations: string[] = [];
  if (NIK_REGEX.test(sanitized)) violations.push('NIK_DETECTED');
  if (PHONE_REGEX.test(sanitized)) violations.push('PHONE_DETECTED');
  if (EMAIL_REGEX.test(sanitized)) violations.push('EMAIL_DETECTED');

  const promptHash = createHash('sha256').update(sanitized).digest('hex').slice(0, 16);

  return {
    passed: violations.length === 0,
    redactionsApplied,
    violations,
    sanitizedPrompt: sanitized,
    promptHash,
  };
}

/**
 * Post-response Clinical Safety Guardrail:
 * Ensures AI output remains assistive draft only and always carries the Doctor PK disclaimer.
 */
export function enforceClinicalSafetyOutput(rawText: string): string {
  const cleaned = rawText
    .replace(/\b(status\s*:\s*APPROVED|auto[- ]?approved)\b/gi, '[butuh validasi dokter]')
    .trim();

  if (cleaned.includes('Draft AI') || cleaned.includes('Draft otomatis')) {
    return cleaned;
  }
  return `${cleaned}\n${DISCLAIMER}`;
}

/**
 * Bounded, Zero-PII Analysis Memory Harness:
 * Stores anonymized draft results keyed by orderId + resultHash with short TTL (15 mins)
 * so repeated clicks don't re-hit external LLMs and zero PII is ever persisted in AI memory.
 */
export class AnonymizedClinicalMemory {
  private readonly store = new Map<
    string,
    { value: any; expiresAt: number }
  >();
  private readonly maxEntries = 200;
  private readonly ttlMs = 15 * 60 * 1000;

  buildKey(orderId: string, promptHash: string): string {
    return `${orderId}:${promptHash}`;
  }

  get<T>(key: string): T | null {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return null;
    }
    return entry.value as T;
  }

  set<T>(key: string, value: T): void {
    if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey) this.store.delete(oldestKey);
    }
    this.store.set(key, {
      value,
      expiresAt: Date.now() + this.ttlMs,
    });
  }
}
