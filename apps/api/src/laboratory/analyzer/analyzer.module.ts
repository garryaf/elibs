import { Module, forwardRef } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { AuditModule } from '../audit/audit.module';
import { CriticalValueModule } from '../critical-value/critical-value.module';
import { ReagentModule } from '../reagent/reagent.module';
import { AnalyzerController } from './analyzer.controller';
import { AnalyzerService } from './analyzer.service';
import { AnalyzerImportProcessor } from './analyzer-import.processor';

@Module({
  imports: [
    BullModule.registerQueue({ name: 'analyzer-batch-import' }),
    AuditModule,
    ReagentModule,
    forwardRef(() => CriticalValueModule),
  ],
  controllers: [AnalyzerController],
  providers: [AnalyzerService, AnalyzerImportProcessor],
  exports: [AnalyzerService],
})
export class AnalyzerModule {}
