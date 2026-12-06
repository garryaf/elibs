import { AiPreQcService } from '../ai-pre-qc.service';

describe('AiPreQcService (Pre-QC & Delta Check Agent Harness)', () => {
  const createService = (llmContent: string | null = null) => {
    const prisma = {
      order: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'order-1',
          patientId: 'patient-1',
          patient: { gender: 'MALE', dateOfBirth: new Date('1990-01-01') },
          orderDetails: [
            {
              id: 'od-1',
              testId: 'test-glu',
              resultValue: '550',
              test: {
                id: 'test-glu',
                code: 'GDP',
                name: 'Glukosa Puasa',
                unit: 'mg/dL',
                deltaAlertThreshold: 40,
                referenceValues: [
                  {
                    gender: 'MALE',
                    minAge: 0,
                    maxAge: 150,
                    minRef: 70,
                    maxRef: 110,
                    criticalMin: 40,
                    criticalMax: 400,
                  },
                ],
              },
            },
          ],
        }),
      },
      orderDetail: {
        findMany: jest.fn().mockResolvedValue([
          { testId: 'test-glu', resultValue: '100' },
        ]),
      },
    } as any;

    const llmGateway = {
      complete: jest.fn().mockResolvedValue({
        provider: llmContent ? 'GROQ_LLM' : 'RULE_ENGINE',
        model: llmContent ? 'llama-3.3-70b-versatile' : 'local-rules-v1',
        content: llmContent,
        pdpGuarded: true,
        fallbackChain: [],
      }),
    } as any;

    const auditService = { log: jest.fn().mockResolvedValue(undefined) } as any;

    return {
      service: new AiPreQcService(prisma, llmGateway, auditService),
      auditService,
    };
  };

  it('flags critical/extreme values with HOLD and repeat test advice', async () => {
    const { service, auditService } = createService(null);
    const res = await service.analyzeOrder('order-1', 'analis-1');

    expect(res.overallStatus).toBe('HOLD');
    expect(res.alerts).toHaveLength(1);
    expect(res.alerts[0]).toMatchObject({
      testCode: 'GDP',
      severity: 'CRITICAL',
      shouldRepeatTest: true,
    });
    expect(auditService.log).toHaveBeenCalledWith(
      'analis-1',
      'AI_PRE_QC_CHECK',
      'Order',
      'order-1',
      null,
      expect.objectContaining({ overallStatus: 'HOLD', pdpGuarded: true }),
    );
  });

  it('strips hallucinated test codes from LLM output', () => {
    const { service } = createService();
    const parsed = service.parseAndValidateLlmOutput(
      JSON.stringify({
        overallStatus: 'REVIEW',
        summary: 'Perlu cek ulang GDP.',
        alerts: [
          {
            testCode: 'FAKE_CODE',
            severity: 'CRITICAL',
            issue: 'Hallucinated',
            action: 'Ignore',
            shouldRepeatTest: true,
          },
          {
            testCode: 'GDP',
            severity: 'WARNING',
            issue: 'Delta naik tajam',
            action: 'Ulangi pemeriksaan',
            shouldRepeatTest: true,
          },
        ],
      }),
      [
        {
          testId: 'test-glu',
          testCode: 'GDP',
          testName: 'Glukosa Puasa',
          unit: 'mg/dL',
          resultValue: '250',
          numericValue: 250,
          minRef: 70,
          maxRef: 110,
          criticalMin: 40,
          criticalMax: 400,
          previousValue: '100',
          deltaPercent: 150,
          deltaThreshold: 40,
        },
      ],
    );

    expect(parsed?.alerts).toHaveLength(1);
    expect(parsed?.alerts[0].testCode).toBe('GDP');
  });

  it('downgrades over-flagged mild/borderline LLM alerts to PASS with shouldRepeatTest=false', () => {
    const { service } = createService();
    const parsed = service.parseAndValidateLlmOutput(
      JSON.stringify({
        overallStatus: 'HOLD',
        summary: 'Perlu pemeriksaan ulang.',
        alerts: [
          {
            testCode: 'KOA-APTT',
            severity: 'CRITICAL',
            issue: 'APTT 40 sec sedikit di atas referensi.',
            action: 'Perlu pemeriksaan ulang.',
            shouldRepeatTest: true,
          },
        ],
      }),
      [
        {
          testId: 'test-aptt',
          testCode: 'KOA-APTT',
          testName: 'APTT',
          unit: 'sec',
          resultValue: '40',
          numericValue: 40,
          minRef: 25,
          maxRef: 35,
          criticalMin: null,
          criticalMax: 60,
          previousValue: null,
          deltaPercent: null,
          deltaThreshold: null,
        },
      ],
    );

    expect(parsed?.overallStatus).toBe('PASS');
    expect(parsed?.alerts[0].severity).toBe('INFO');
    expect(parsed?.alerts[0].shouldRepeatTest).toBe(false);
  });
});
