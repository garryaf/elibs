import {
  Controller,
  Get,
  Query,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { CacheInterceptor, CacheTTL } from '@nestjs/cache-manager';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { DashboardService } from './dashboard.service';
import { AiExecutiveInsightService } from './ai-executive-insight.service';
import { RegionDistributionQueryDto } from './dto/region-distribution-query.dto';

@Controller('api/v1/dashboard')
@UseGuards(JwtAuthGuard, RolesGuard)
@UseInterceptors(CacheInterceptor)
export class DashboardController {
  constructor(
    private readonly dashboardService: DashboardService,
    private readonly aiExecutiveInsightService: AiExecutiveInsightService,
  ) {}

  @Get('ai-executive-insight')
  @CacheTTL(30000)
  @Roles(Role.OWNER, Role.MANAGER, Role.ADMIN, Role.SUPER_ADMIN)
  async getAiExecutiveInsight(@CurrentUser() user: { id: string }) {
    return this.aiExecutiveInsightService.generateDailyInsight(user.id);
  }

  @Get('executive-summary')
  @CacheTTL(15000) // 15 seconds - dashboard refreshes frequently
  @Roles(
    Role.OWNER,
    Role.MANAGER,
    Role.ADMIN,
    Role.SUPER_ADMIN,
    Role.KASIR,
    Role.CS,
    Role.MARKETING,
  )
  async getExecutiveSummary() {
    return this.dashboardService.getExecutiveSummary();
  }

  @Get('recent-orders')
  @Roles(
    Role.OWNER,
    Role.MANAGER,
    Role.ADMIN,
    Role.SUPER_ADMIN,
    Role.KASIR,
    Role.CS,
    Role.MARKETING,
  )
  async getRecentOrders() {
    return this.dashboardService.getRecentOrders();
  }

  // Intentional: KASIR sees executive-summary and recent-orders but NOT lab analytics.
  // Lab analytics are for management roles only (OWNER, MANAGER, ADMIN, SUPER_ADMIN).

  @Get('lab-summary')
  @Roles(Role.OWNER, Role.MANAGER, Role.ADMIN, Role.SUPER_ADMIN)
  async getLabSummary() {
    return this.dashboardService.getLabSummary();
  }

  @Get('lab-volume')
  @Roles(Role.OWNER, Role.MANAGER, Role.ADMIN, Role.SUPER_ADMIN)
  async getLabVolume(@Query('days') days?: string) {
    const parsed = parseInt(days ?? '', 10);
    // Clamp: the service returns one zero-filled entry per day.
    const numDays = Number.isNaN(parsed)
      ? 30
      : Math.min(Math.max(parsed, 1), 366);
    return this.dashboardService.getLabVolume(numDays);
  }

  @Get('region-distribution')
  @Roles(Role.OWNER, Role.MANAGER, Role.ADMIN, Role.SUPER_ADMIN)
  async getRegionDistribution(@Query() query: RegionDistributionQueryDto) {
    const data = await this.dashboardService.getRegionDistribution(query);
    return {
      success: true,
      message: 'Region distribution retrieved successfully',
      data,
    };
  }

  @Get('comparison-metrics')
  @CacheTTL(30000) // 30 seconds
  @Roles(Role.OWNER, Role.MANAGER, Role.ADMIN, Role.SUPER_ADMIN, Role.KASIR)
  async getComparisonMetrics() {
    return this.dashboardService.getComparisonMetrics();
  }

  @Get('phased-tat')
  @CacheTTL(60000) // 1 minute
  @Roles(Role.OWNER, Role.MANAGER, Role.ADMIN, Role.SUPER_ADMIN)
  async getPhasedTat(@Query('slaTarget') slaTarget?: string) {
    const target = slaTarget ? parseInt(slaTarget, 10) : 120;
    return this.dashboardService.getPhasedTat(target);
  }

  @Get('workload-distribution')
  @CacheTTL(60000)
  @Roles(Role.OWNER, Role.MANAGER, Role.ADMIN, Role.SUPER_ADMIN)
  async getWorkloadDistribution() {
    return this.dashboardService.getWorkloadDistribution();
  }

  @Get('revenue-breakdown')
  @CacheTTL(30000)
  @Roles(Role.OWNER, Role.MANAGER, Role.ADMIN, Role.SUPER_ADMIN, Role.KASIR)
  async getRevenueBreakdown() {
    return this.dashboardService.getRevenueBreakdown();
  }
}
