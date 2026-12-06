import { Module } from '@nestjs/common';
import { SatusehatController } from './satusehat.controller';
import { SatusehatService } from './satusehat.service';

@Module({
  controllers: [SatusehatController],
  providers: [SatusehatService],
  exports: [SatusehatService],
})
export class SatusehatModule {}
