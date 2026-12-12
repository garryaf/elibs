import { DashboardService } from '../dashboard.service';
import { PrismaService } from '../../../common/prisma/prisma.service';

describe('DashboardService - getLabVolume', () => {
  const findMany = jest.fn();
  const service = new DashboardService({
    order: { findMany },
  } as unknown as PrismaService);

  beforeEach(() => {
    // 2026-12-12 10:00 WIB
    jest.useFakeTimers({ now: new Date('2026-12-12T03:00:00.000Z') });
    findMany.mockReset();
  });

  afterEach(() => jest.useRealTimers());

  it('returns exactly `days` WIB days ending today, zero-filled', async () => {
    findMany.mockResolvedValue([
      { createdAt: new Date('2026-12-05T16:59:59.000Z') }, // 05 Dec 23:59 WIB, outside range
      { createdAt: new Date('2026-12-06T18:30:00.000Z') }, // 07 Dec 01:30 WIB
      { createdAt: new Date('2026-12-12T02:00:00.000Z') }, // 12 Dec 09:00 WIB
    ]);

    const result = await service.getLabVolume(7);

    expect(findMany.mock.calls[0][0].where.createdAt.gte.toISOString()).toBe(
      '2026-12-05T17:00:00.000Z', // 06 Dec 00:00 WIB
    );
    expect(result).toEqual([
      { date: '2026-12-06', count: 0 },
      { date: '2026-12-07', count: 1 },
      { date: '2026-12-08', count: 0 },
      { date: '2026-12-09', count: 0 },
      { date: '2026-12-10', count: 0 },
      { date: '2026-12-11', count: 0 },
      { date: '2026-12-12', count: 1 },
    ]);
  });
});
