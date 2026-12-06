import { enforcePdpEgressGuardrail, enforceClinicalSafetyOutput, AnonymizedClinicalMemory } from '../pdp-guardrail';

describe('UU PDP Guardrail & Memory Harness', () => {
  it('redacts explicit patient PII and generic PII patterns before external LLM egress', () => {
    const raw =
      'Pasien Budi Santoso (NIK 3174010101900001, MRN-2026001, HP 081234567890, Jl. Sudirman No 10, email budi@mail.com). Glukosa: 210 mg/dL [HIGH].';

    const report = enforcePdpEgressGuardrail(raw, {
      name: 'Budi Santoso',
      nik: '3174010101900001',
      mrn: 'MRN-2026001',
      phone: '081234567890',
      address: 'Jl. Sudirman No 10',
    });

    expect(report.passed).toBe(true);
    expect(report.redactionsApplied).toBeGreaterThanOrEqual(5);
    expect(report.sanitizedPrompt).not.toContain('Budi Santoso');
    expect(report.sanitizedPrompt).not.toContain('3174010101900001');
    expect(report.sanitizedPrompt).not.toContain('081234567890');
    expect(report.sanitizedPrompt).not.toContain('budi@mail.com');
    expect(report.sanitizedPrompt).toContain('Glukosa: 210 mg/dL [HIGH]');
  });

  it('appends mandatory Doctor PK disclaimer and strips auto-approval claims', () => {
    const out = enforceClinicalSafetyOutput('Hasil normal. status: APPROVED.');
    expect(out).not.toContain('status: APPROVED');
    expect(out).toContain('[Draft AI — mohon verifikasi Dokter PK sebelum validasi akhir]');
  });

  it('caches anonymized results by key without storing PII', () => {
    const mem = new AnonymizedClinicalMemory();
    const key = mem.buildKey('order-1', 'hash-abc');
    mem.set(key, { draft: 'test' });
    expect(mem.get<{ draft: string }>(key)).toEqual({ draft: 'test' });
  });
});
