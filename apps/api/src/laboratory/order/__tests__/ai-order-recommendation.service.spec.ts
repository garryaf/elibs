import { AiOrderRecommendationService } from '../ai-order-recommendation.service';

describe('AiOrderRecommendationService (Order Recommendation Agent Harness)', () => {
  const mockTests = [
    {
      id: '11111111-1111-4111-8111-111111111111',
      code: 'GDP',
      name: 'Glukosa Puasa',
      categoryName: 'Kimia Klinik',
      price: 50000,
    },
    {
      id: '22222222-2222-4222-8222-222222222222',
      code: 'HBA1C',
      name: 'HbA1c',
      categoryName: 'Kimia Klinik',
      price: 180000,
    },
    {
      id: '33333333-3333-4333-8333-333333333333',
      code: 'CHOL',
      name: 'Kolesterol Total',
      categoryName: 'Kimia Klinik',
      price: 60000,
    },
  ];

  const mockPanels = [
    {
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      name: 'Paket Diabetes Lengkap',
      description: 'GDP + HbA1c',
      netPrice: 195000,
      testIds: [
        '11111111-1111-4111-8111-111111111111',
        '22222222-2222-4222-8222-222222222222',
      ],
      testNames: ['Glukosa Puasa', 'HbA1c'],
    },
  ];

  const createService = (llmContent: string | null = null) => {
    const prisma = {
      testMaster: {
        findMany: jest.fn().mockResolvedValue(
          mockTests.map((t) => ({
            id: t.id,
            code: t.code,
            name: t.name,
            price: t.price,
            category: { name: t.categoryName },
          })),
        ),
      },
      panel: {
        findMany: jest.fn().mockResolvedValue(
          mockPanels.map((p) => ({
            id: p.id,
            name: p.name,
            description: p.description,
            price: p.netPrice,
            discount: 0,
            panelTests: p.testIds.map((tid) => ({
              testId: tid,
              test: {
                id: tid,
                name: mockTests.find((t) => t.id === tid)?.name ?? '',
                isActive: true,
                deletedAt: null,
              },
            })),
          })),
        ),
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

    const auditService = {
      log: jest.fn().mockResolvedValue(undefined),
    } as any;

    return {
      service: new AiOrderRecommendationService(prisma, llmGateway, auditService),
      auditService,
    };
  };

  it('detects BUNDLE_SAVING with exact saving and replaceTestIds', () => {
    const { service } = createService();
    const recs = service.buildDeterministicRecommendations(
      [mockTests[0].id, mockTests[1].id],
      [],
      mockTests,
      mockPanels,
    );

    expect(recs).toHaveLength(1);
    expect(recs[0]).toMatchObject({
      type: 'BUNDLE_SAVING',
      targetKind: 'PANEL',
      panelId: mockPanels[0].id,
      price: 195000,
      estimatedSaving: 35000,
      replaceTestIds: [mockTests[0].id, mockTests[1].id],
    });
  });

  it('suggests COMPLETENESS pair when only GDP is selected', () => {
    const { service } = createService();
    const recs = service.buildDeterministicRecommendations(
      [mockTests[0].id],
      [],
      mockTests,
      mockPanels,
    );

    expect(recs.some((r) => r.type === 'COMPLETENESS' && r.testId === mockTests[1].id)).toBe(true);
  });

  it('strips hallucinated IDs from LLM output and enforces DB prices', () => {
    const { service } = createService();
    const testMap = new Map(mockTests.map((t) => [t.id, t]));
    const panelMap = new Map(mockPanels.map((p) => [p.id, p]));

    const validated = service.parseAndValidateLlmOutput(
      JSON.stringify({
        recommendations: [
          {
            type: 'COMPLETENESS',
            targetKind: 'TEST',
            testId: '99999999-9999-4999-8999-999999999999',
            reason: 'Fake test',
          },
          {
            type: 'BUNDLE_SAVING',
            targetKind: 'PANEL',
            panelId: mockPanels[0].id,
            reason: 'Hemat dengan paket diabetes',
          },
        ],
      }),
      [mockTests[0].id, mockTests[1].id],
      [],
      testMap,
      panelMap,
    );

    expect(validated).toHaveLength(1);
    expect(validated[0].panelId).toBe(mockPanels[0].id);
    expect(validated[0].estimatedSaving).toBe(35000);
  });

  it('logs audit event without PII and falls back cleanly', async () => {
    const { service, auditService } = createService(null);
    const res = await service.recommend(
      { testIds: [mockTests[0].id, mockTests[1].id], panelIds: [] },
      'user-123',
    );

    expect(res.provider).toBe('RULE_ENGINE');
    expect(res.pdpGuarded).toBe(true);
    expect(res.recommendations.length).toBeGreaterThan(0);
    expect(auditService.log).toHaveBeenCalledWith(
      'user-123',
      'AI_ORDER_RECOMMENDATION',
      'Order',
      'preview',
      null,
      expect.objectContaining({
        provider: 'RULE_ENGINE',
        selectedTestCount: 2,
        pdpGuarded: true,
      }),
    );
  });
});
