import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { Decimal } from '@prisma/client/runtime/library';
import {
  evaluateNewestResult,
  QCResultData,
  WestgardResult,
} from './westgard.engine';
import { CreateQCSampleDto, RecordQCRunDto } from './dto';

@Injectable()
export class QCService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * List all QC samples, ordered by most recently created first.
   */
  async getQCSamples() {
    return this.prisma.qCSample.findMany({
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * Create a new QC sample record.
   * QC samples are control materials run alongside patient samples to verify
   * analyzer accuracy.
   */
  async createQCSample(dto: CreateQCSampleDto) {
    return this.prisma.qCSample.create({
      data: {
        name: dto.name,
        lotNumber: dto.lotNumber,
        manufacturer: dto.manufacturer ?? null,
        level: dto.level,
        expiryDate: new Date(dto.expiryDate),
      },
    });
  }

  /**
   * Record a QC run with results.
   * For each result, calculates the zScore ((value - expectedMean) / expectedSD),
   * evaluates Westgard rules, and stores pass/fail status per result.
   */
  async recordQCRun(dto: RecordQCRunDto, userId: string) {
    const qcSample = await this.prisma.qCSample.findUnique({
      where: { id: dto.qcSampleId },
    });

    if (!qcSample) {
      throw new NotFoundException('QC sample not found');
    }

    // Create the QC run and all results in a transaction
    const qcRun = await this.prisma.$transaction(async (tx) => {
      const run = await tx.qCRun.create({
        data: {
          qcSampleId: dto.qcSampleId,
          testId: dto.testId,
          equipmentId: dto.equipmentId ?? null,
          performedBy: userId,
          notes: dto.notes ?? null,
        },
      });

      // Most recent previous results, flipped to oldest-first for the rule
      // engine. 10x is the longest rule: 9 previous values + the new one.
      const recentResults = (
        await tx.qCResult.findMany({
          where: {
            qcRun: {
              qcSampleId: dto.qcSampleId,
              testId: dto.testId,
            },
          },
          orderBy: { qcRun: { runDate: 'desc' } },
          take: 9,
        })
      ).reverse();

      // Process each result: calculate zScore and evaluate Westgard
      const resultRecords = [];
      for (const result of dto.results) {
        const zScore =
          result.expectedSD !== 0
            ? (result.resultValue - result.expectedMean) / result.expectedSD
            : 0;

        // Build the full result history including this new value
        const allResults: QCResultData[] = [
          ...recentResults.map((r) => ({ value: Number(r.resultValue) })),
          ...resultRecords.map((r) => ({ value: Number(r.resultValue) })),
          { value: result.resultValue },
        ];

        const westgardResult = evaluateNewestResult(
          allResults,
          result.expectedMean,
          result.expectedSD,
        );

        // Determine the first violated rejection rule (if any)
        const rejectionViolation = westgardResult.violations.find(
          (v) => v.rule !== '1-2s',
        );

        const qcResult = await tx.qCResult.create({
          data: {
            qcRunId: run.id,
            resultValue: new Decimal(result.resultValue.toFixed(4)),
            expectedMean: new Decimal(result.expectedMean.toFixed(4)),
            expectedSD: new Decimal(result.expectedSD.toFixed(4)),
            zScore: new Decimal(zScore.toFixed(3)),
            westgardPass: westgardResult.passed,
            violatedRule: rejectionViolation?.rule ?? null,
          },
        });

        resultRecords.push(qcResult);
      }

      return { ...run, results: resultRecords };
    });

    return qcRun;
  }

  /**
   * Evaluate Westgard rules for a given QC sample and test combination.
   * Queries recent QC results and runs the Westgard multi-rule engine.
   */
  async evaluateWestgard(
    qcSampleId: string,
    testId: string,
  ): Promise<WestgardResult> {
    // Most recent results for this sample+test, flipped to oldest-first
    const recentResults = (
      await this.prisma.qCResult.findMany({
        where: {
          qcRun: {
            qcSampleId,
            testId,
          },
        },
        orderBy: { qcRun: { runDate: 'desc' } },
        take: 10,
      })
    ).reverse();

    if (recentResults.length === 0) {
      return { passed: true, violations: [] };
    }

    // Use the expected mean and SD from the most recent result
    const latestResult = recentResults[recentResults.length - 1];
    const mean = Number(latestResult.expectedMean);
    const sd = Number(latestResult.expectedSD);

    const resultData: QCResultData[] = recentResults.map((r) => ({
      value: Number(r.resultValue),
    }));

    return evaluateNewestResult(resultData, mean, sd);
  }

  /**
   * Get Levey-Jennings chart data for one QC sample and one test.
   * Without testId the first test that has runs for this sample is used, so
   * values of different tests are never mixed on one chart.
   * mean/sd are the target of the latest result (the current target).
   *
   * @param qcSampleId - The QC sample to get chart data for
   * @param testId - Optional test; defaults to the first test with runs
   */
  async getLeveyJenningsData(qcSampleId: string, testId?: string) {
    const qcSample = await this.prisma.qCSample.findUnique({
      where: { id: qcSampleId },
    });

    if (!qcSample) {
      throw new NotFoundException('QC sample not found');
    }

    const testRuns = await this.prisma.qCRun.findMany({
      where: { qcSampleId },
      distinct: ['testId'],
      select: { testId: true },
    });
    const tests = await this.prisma.testMaster.findMany({
      where: { id: { in: testRuns.map((r) => r.testId) } },
      select: { id: true, code: true, name: true },
      orderBy: { name: 'asc' },
    });
    const selectedTestId = testId ?? tests[0]?.id ?? null;

    const runs = selectedTestId
      ? await this.prisma.qCRun.findMany({
          where: { qcSampleId, testId: selectedTestId },
          orderBy: { runDate: 'asc' },
          include: { results: true },
        })
      : [];

    const dataPoints = runs.flatMap((run) =>
      run.results.map((result) => ({
        runId: run.id,
        date: run.runDate,
        value: Number(result.resultValue),
        expectedMean: Number(result.expectedMean),
        expectedSD: Number(result.expectedSD),
        zScore: Number(result.zScore),
        westgardPass: result.westgardPass,
        violatedRule: result.violatedRule,
      })),
    );
    const latest = dataPoints[dataPoints.length - 1];

    return {
      qcSample: {
        id: qcSample.id,
        name: qcSample.name,
        lotNumber: qcSample.lotNumber,
        level: qcSample.level,
      },
      tests,
      testId: selectedTestId,
      mean: latest?.expectedMean ?? null,
      sd: latest?.expectedSD ?? null,
      totalPoints: dataPoints.length,
      dataPoints,
    };
  }

  /**
   * Get current QC status for a specific test.
   * Returns the latest QC run result and Westgard evaluation.
   */
  async getQCStatus(testId: string) {
    const latestRun = await this.prisma.qCRun.findFirst({
      where: { testId },
      orderBy: { runDate: 'desc' },
      include: {
        results: true,
        qcSample: {
          select: { id: true, name: true, lotNumber: true, level: true },
        },
      },
    });

    if (!latestRun) {
      return {
        testId,
        status: 'NO_DATA',
        message: 'No QC runs recorded for this test',
        lastRunDate: null,
        isValid: true,
      };
    }

    const hasFailure = latestRun.results.some((result) => !result.westgardPass);

    const violations = latestRun.results
      .filter((r) => !r.westgardPass && r.violatedRule)
      .map((r) => r.violatedRule);

    return {
      testId,
      status: hasFailure ? 'FAILED' : 'PASSED',
      isValid: !hasFailure,
      lastRunDate: latestRun.runDate,
      lastRunId: latestRun.id,
      qcSample: latestRun.qcSample,
      violations,
      resultCount: latestRun.results.length,
    };
  }

  /**
   * Get QC dashboard overview data, shaped for the web QC page.
   * Per-test status follows the latest run of each test, the same rule
   * isQCValid() uses to block verification. Run totals cover the last 30 days.
   */
  async getDashboardData() {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const since = new Date(startOfToday);
    since.setDate(since.getDate() - 30);

    const [totalSamples, activeSamples, totalRunsToday, runs] =
      await Promise.all([
        this.prisma.qCSample.count(),
        this.prisma.qCSample.count({ where: { isActive: true } }),
        this.prisma.qCRun.count({ where: { runDate: { gte: startOfToday } } }),
        this.prisma.qCRun.findMany({
          where: { runDate: { gte: since } },
          orderBy: { runDate: 'desc' },
          include: { results: true },
        }),
      ]);

    const tests = await this.prisma.testMaster.findMany({
      where: { id: { in: [...new Set(runs.map((r) => r.testId))] } },
      select: { id: true, code: true, name: true },
    });
    const testById = new Map(tests.map((t) => [t.id, t]));

    type Run = (typeof runs)[number];
    const runPassed = (run: Run) => run.results.every((r) => r.westgardPass);

    // Runs are newest first, so the first run seen per test is its latest.
    const byTest = new Map<
      string,
      { latest: Run; total: number; passed: number }
    >();
    for (const run of runs) {
      const entry = byTest.get(run.testId) ?? {
        latest: run,
        total: 0,
        passed: 0,
      };
      entry.total++;
      if (runPassed(run)) entry.passed++;
      byTest.set(run.testId, entry);
    }

    const testStatuses = [...byTest.entries()].map(([testId, entry]) => ({
      testId,
      testCode: testById.get(testId)?.code ?? '-',
      testName: testById.get(testId)?.name ?? '-',
      lastRunDate: entry.latest.runDate,
      passed: runPassed(entry.latest),
      violatedRule:
        entry.latest.results.find((r) => !r.westgardPass)?.violatedRule ??
        undefined,
      totalRuns: entry.total,
      passRate: (entry.passed / entry.total) * 100,
    }));

    const recentViolations = runs
      .flatMap((run) =>
        run.results
          .filter((r) => !r.westgardPass)
          .map((r) => ({
            id: r.id,
            testName: testById.get(run.testId)?.name ?? '-',
            rule: r.violatedRule ?? '-',
            date: run.runDate,
            value: Number(r.resultValue),
          })),
      )
      .slice(0, 10);

    return {
      totalSamples,
      activeSamples,
      totalRunsToday,
      passRate: runs.length
        ? (runs.filter(runPassed).length / runs.length) * 100
        : 0,
      testStatuses,
      recentViolations,
    };
  }

  /**
   * Check if the most recent QC run for a given test passed Westgard rules.
   * Used by VerificationService to block verification when QC fails.
   *
   * @param testId - The test to check QC validity for
   * @param analyzerId - Optional analyzer/equipment ID to scope the check
   * @returns true if QC is valid (passed), false if QC has violations that block verification
   */
  async isQCValid(testId: string, analyzerId?: string): Promise<boolean> {
    // Find the most recent QC run for this test (optionally scoped to analyzer)
    const whereClause: Record<string, unknown> = { testId };
    if (analyzerId) {
      whereClause.equipmentId = analyzerId;
    }

    const latestRun = await this.prisma.qCRun.findFirst({
      where: whereClause,
      orderBy: { runDate: 'desc' },
      include: {
        results: true,
      },
    });

    // If no QC run exists for this test, consider QC as valid
    // (no QC data means no violations to block on)
    if (!latestRun) {
      return true;
    }

    // If any result in the latest run failed Westgard rules, QC is invalid
    const hasFailure = latestRun.results.some((result) => !result.westgardPass);

    return !hasFailure;
  }
}
