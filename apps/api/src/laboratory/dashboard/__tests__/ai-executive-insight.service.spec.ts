import { AiExecutiveInsightService } from '../ai-executive-insight.service';

describe('AiExecutiveInsightService (Executive Insight Agent Harness)', () => {
  const createService = (llmContent: string | null = null) => {
    const prisma = {
      order: {
        count: jest
          .fn()
          .mockResolvedValueOnce(20) // ordersToday
          .mockResolvedValueOnce(70) // orders7d (avg 10/day -> +100% spike)
          .mockResolvedValueOnce(6), // tatOverdueCount -> HIGH
        aggregate: jest
          .fn()
          .mockResolvedValueOnce({ _sum: { amountPaid: 2000000 } }) // revToday
          .mockResolvedValueOnce({ _sum: { amountPaid: 35000000 } }), // rev7d (avg 5M/day -> -60%)
      },
      orderDetail: {
        count: jest.fn().mockResolvedValue(3), // criticalTodayCount -> HIGH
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
      service: new AiExecutiveInsightService(prisma, llmGateway, auditService),
      auditService,
    };
  };

  it('detects TAT, CRITICAL, REVENUE, and VOLUME anomalies deterministically and logs audit', async () => {
    const { service, auditService } = createService(null);
    const res = await service.generateDailyInsight('owner-1');

    expect(res.provider).toBe('RULE_ENGINE');
    expect(res.pdpGuarded).toBe(true);
    expect(res.anomalies.map((a) => a.metric)).toEqual(
      expect.arrayContaining(['TAT', 'CRITICAL', 'REVENUE', 'VOLUME']),
    );
    expect(auditService.log).toHaveBeenCalledWith(
      'owner-1',
      'AI_EXECUTIVE_INSIGHT',
      'Dashboard',
      expect.any(String),
      null,
      expect.objectContaining({
        provider: 'RULE_ENGINE',
        anomalyCount: 4,
        pdpGuarded: true,
      }),
    );
  });
});
