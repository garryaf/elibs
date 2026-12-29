import { QCService } from '../qc.service';

describe('QCService', () => {
  const sampleId = '11111111-1111-4111-8111-111111111111';
  const testId = '22222222-2222-4222-8222-222222222222';

  it('recordQCRun evaluates Westgard against the most recent history', async () => {
    const tx = {
      qCRun: { create: jest.fn().mockResolvedValue({ id: 'run-new' }) },
      qCResult: {
        // Newest first, as returned for orderBy runDate desc
        findMany: jest
          .fn()
          .mockResolvedValue([{ resultValue: 112 }, { resultValue: 100 }]),
        create: jest.fn(({ data }) =>
          Promise.resolve({ id: 'res-new', ...data }),
        ),
      },
    };
    const prisma = {
      qCSample: { findUnique: jest.fn().mockResolvedValue({ id: sampleId }) },
      $transaction: jest.fn((fn) => fn(tx)),
    } as any;

    const run = await new QCService(prisma).recordQCRun(
      {
        qcSampleId: sampleId,
        testId,
        results: [{ resultValue: 112, expectedMean: 100, expectedSD: 5 }],
      },
      'user-1',
    );

    expect(tx.qCResult.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ orderBy: { qcRun: { runDate: 'desc' } } }),
    );
    // Previous run (112) + this run (112) are both above +2SD
    expect(run.results[0].westgardPass).toBe(false);
    expect(run.results[0].violatedRule).toBe('2-2s');
  });

  it('getDashboardData returns the shape the QC page reads', async () => {
    const now = new Date();
    const prisma = {
      qCSample: {
        count: jest.fn().mockResolvedValueOnce(3).mockResolvedValueOnce(2),
      },
      qCRun: {
        count: jest.fn().mockResolvedValue(1),
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'run-2',
            testId,
            runDate: now,
            results: [
              {
                id: 'res-2',
                westgardPass: false,
                violatedRule: '1-3s',
                resultValue: 120,
              },
            ],
          },
          {
            id: 'run-1',
            testId,
            runDate: new Date(now.getTime() - 86_400_000),
            results: [
              {
                id: 'res-1',
                westgardPass: true,
                violatedRule: null,
                resultValue: 101,
              },
            ],
          },
        ]),
      },
      testMaster: {
        findMany: jest
          .fn()
          .mockResolvedValue([{ id: testId, code: 'GLU', name: 'Glukosa' }]),
      },
    } as any;

    const data = await new QCService(prisma).getDashboardData();

    expect(data).toMatchObject({
      totalSamples: 3,
      activeSamples: 2,
      totalRunsToday: 1,
      passRate: 50,
      testStatuses: [
        {
          testId,
          testCode: 'GLU',
          testName: 'Glukosa',
          passed: false,
          violatedRule: '1-3s',
          totalRuns: 2,
          passRate: 50,
        },
      ],
    });
    expect(data.recentViolations).toEqual([
      expect.objectContaining({ rule: '1-3s', value: 120 }),
    ]);
  });

  it('getLeveyJenningsData charts one test and returns the latest target', async () => {
    const prisma = {
      qCSample: {
        findUnique: jest.fn().mockResolvedValue({
          id: sampleId,
          name: 'Control L1',
          lotNumber: 'LOT-1',
          level: 1,
        }),
      },
      qCRun: {
        findMany: jest
          .fn()
          .mockResolvedValueOnce([{ testId }])
          .mockResolvedValueOnce([
            {
              id: 'run-1',
              runDate: new Date('2026-12-01T08:00:00Z'),
              results: [
                {
                  resultValue: 98,
                  expectedMean: 100,
                  expectedSD: 5,
                  zScore: -0.4,
                  westgardPass: true,
                  violatedRule: null,
                },
              ],
            },
            {
              id: 'run-2',
              runDate: new Date('2026-12-02T08:00:00Z'),
              results: [
                {
                  resultValue: 103,
                  expectedMean: 101,
                  expectedSD: 4,
                  zScore: 0.5,
                  westgardPass: true,
                  violatedRule: null,
                },
              ],
            },
          ]),
      },
      testMaster: {
        findMany: jest
          .fn()
          .mockResolvedValue([{ id: testId, code: 'GLU', name: 'Glukosa' }]),
      },
    } as any;

    const data = await new QCService(prisma).getLeveyJenningsData(sampleId);

    expect(prisma.qCRun.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({ where: { qcSampleId: sampleId, testId } }),
    );
    expect(data).toMatchObject({ testId, mean: 101, sd: 4, totalPoints: 2 });
    expect(data.dataPoints[1]).toMatchObject({ value: 103 });
  });
});
