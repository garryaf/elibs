import {
  AiClinicalService,
  buildAnonymizedClinicalPrompt,
} from '../ai-clinical.service';

describe('AiClinicalService (Groq -> OpenRouter Free -> OpenRouter Paid -> Rule Engine)', () => {
  const originalEnv = process.env;
  const originalFetch = global.fetch;

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.GROQ_API_KEY;
    delete process.env.OPENROUTER_API_KEY;
    delete process.env.OPENROUTER_PAID_ENABLED;
  });

  afterAll(() => {
    process.env = originalEnv;
    global.fetch = originalFetch;
  });

  it('builds anonymized prompt without PII', () => {
    const prompt = buildAnonymizedClinicalPrompt({
      ageYears: 45,
      gender: 'MALE',
      details: [
        {
          testCode: 'GLU',
          testName: 'Glukosa Puasa',
          resultValue: '195',
          unit: 'mg/dL',
          flag: 'HIGH',
        },
      ],
      deltas: [],
    });

    expect(prompt).toContain('Usia: 45 tahun');
    expect(prompt).toContain('Glukosa Puasa (GLU): 195 mg/dL [HIGH]');
    expect(prompt).not.toContain('NIK');
    expect(prompt).not.toContain('MRN');
  });

  it('falls back to RULE_ENGINE when no LLM keys are configured', async () => {
    const svc = new AiClinicalService();
    const res = await svc.generateInterpretation({
      ageYears: 30,
      gender: 'FEMALE',
      details: [
        {
          testCode: 'HGB',
          testName: 'Hemoglobin',
          resultValue: '13.5',
          unit: 'g/dL',
          flag: 'NORMAL',
        },
      ],
      deltas: [],
    });

    expect(res.provider).toBe('RULE_ENGINE');
    expect(res.pdpGuarded).toBe(true);
    expect(res.draft).toContain('batas nilai rujukan normal');
  });

  it('cascades Groq (error) -> OpenRouter Free (422) -> OpenRouter Paid (OK) and enforces disclaimer', async () => {
    process.env.GROQ_API_KEY = 'gsk-test';
    process.env.OPENROUTER_API_KEY = 'or-test';

    global.fetch = jest
      .fn()
      // 1. Groq fails with 429
      .mockResolvedValueOnce({ ok: false, status: 429 })
      // 2. OpenRouter Free fails with 422
      .mockResolvedValueOnce({ ok: false, status: 422 })
      // 3. OpenRouter Paid succeeds
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          choices: [
            {
              message: {
                content: 'Ditemukan hiperglikemia. Disarankan korelasi klinis.',
              },
            },
          ],
        }),
      }) as any;

    const svc = new AiClinicalService();
    const res = await svc.generateInterpretation({
      orderId: 'order-cascade-1',
      ageYears: 50,
      gender: 'MALE',
      details: [
        {
          testCode: 'GLU',
          testName: 'Glukosa Puasa',
          resultValue: '210',
          unit: 'mg/dL',
          flag: 'HIGH',
        },
      ],
      deltas: [],
      forbiddenPii: {
        name: 'Budi Santoso',
        nik: '3174010101900001',
      },
    });

    expect(res.provider).toBe('OPENROUTER_PAID');
    expect(res.pdpGuarded).toBe(true);
    expect(res.fallbackChain).toEqual([
      'GROQ_LLM(HTTP 429)',
      'OPENROUTER_FREE(HTTP 422)',
    ]);
    expect(res.draft).toContain('Draft AI — mohon verifikasi Dokter PK');

    // Second call with same orderId + results hits anonymized memory cache
    const cachedRes = await svc.generateInterpretation({
      orderId: 'order-cascade-1',
      ageYears: 50,
      gender: 'MALE',
      details: [
        {
          testCode: 'GLU',
          testName: 'Glukosa Puasa',
          resultValue: '210',
          unit: 'mg/dL',
          flag: 'HIGH',
        },
      ],
      deltas: [],
    });
    expect(cachedRes.cached).toBe(true);
    expect(global.fetch).toHaveBeenCalledTimes(3);
  });
});
