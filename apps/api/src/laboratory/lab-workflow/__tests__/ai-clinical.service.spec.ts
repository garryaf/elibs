import {
  AiClinicalService,
  buildAnonymizedClinicalPrompt,
} from '../ai-clinical.service';

describe('AiClinicalService (Grok/LLM + Rule Engine Fallback)', () => {
  const originalEnv = process.env;
  const originalFetch = global.fetch;

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.GROK_API_KEY;
    delete process.env.LLM_API_KEY;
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

  it('falls back to RULE_ENGINE when GROK_API_KEY is not configured', async () => {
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
    expect(res.draft).toContain('batas nilai rujukan normal');
  });

  it('uses GROK_LLM when GROK_API_KEY is set and fetch succeeds, and falls back on error', async () => {
    process.env.GROK_API_KEY = 'xai-test-key';
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        choices: [
          {
            message: {
              content:
                'Ditemukan hiperglikemia. Disarankan korelasi klinis. [Draft AI — mohon verifikasi Dokter PK sebelum validasi akhir]',
            },
          },
        ],
      }),
    }) as any;

    const svc = new AiClinicalService();
    const okRes = await svc.generateInterpretation({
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

    expect(okRes.provider).toBe('GROK_LLM');
    expect(okRes.draft).toContain('hiperglikemia');

    // Simulate HTTP failure -> automatic fallback
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 503,
    }) as any;

    const fallbackRes = await svc.generateInterpretation({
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

    expect(fallbackRes.provider).toBe('RULE_ENGINE');
    expect(fallbackRes.draft).toContain('Peningkatan parameter: Glukosa Puasa');
  });
});
