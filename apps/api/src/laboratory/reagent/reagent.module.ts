import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { ReagentInventoryController } from './reagent-inventory.controller';
import { ReagentInventoryService } from './reagent-inventory.service';

@Module({
  imports: [AuditModule],
  controllers: [ReagentInventoryController],
  providers: [ReagentInventoryService],
  exports: [ReagentInventoryService],
})
export class ReagentModule {}
