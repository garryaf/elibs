import { Module } from '@nestjs/common';
import { PrismaModule } from '../../common/prisma/prisma.module';
import { AuditModule } from '../audit/audit.module';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';
import { AiExecutiveInsightService } from './ai-executive-insight.service';
import { LlmGatewayService } from '../../common/ai/llm-gateway.service';

@Module({
  imports: [PrismaModule, AuditModule],
  controllers: [DashboardController],
  providers: [DashboardService, AiExecutiveInsightService, LlmGatewayService],
  exports: [DashboardService, AiExecutiveInsightService],
})
export class DashboardModule {}
