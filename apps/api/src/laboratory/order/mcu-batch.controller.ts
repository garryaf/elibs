import { Controller, Get, Post, Body, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import type { Request } from 'express';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { McuBatchService } from './mcu-batch.service';
import { McuBatchRegisterDto } from './dto/mcu-batch.dto';

@ApiTags('MCU Batch Registration')
@ApiBearerAuth()
@Controller('api/v1/mcu')
@UseGuards(JwtAuthGuard, RolesGuard)
export class McuBatchController {
  constructor(private readonly mcuBatchService: McuBatchService) {}

  @Post('batch-register')
  @Roles(
    Role.SUPER_ADMIN,
    Role.ADMIN,
    Role.OWNER,
    Role.MANAGER,
    Role.CS,
    Role.MARKETING,
    Role.KASIR,
  )
  @ApiOperation({
    summary: 'Batch register corporate MCU participants (Patient + Visit + Order)',
  })
  async registerBatch(
    @Body() dto: McuBatchRegisterDto,
    @CurrentUser() user: { id: string; role: Role },
    @Req() req: Request,
  ) {
    return this.mcuBatchService.registerBatch(dto, user.id, req.ip);
  }

  @Get('company-summary')
  @Roles(
    Role.SUPER_ADMIN,
    Role.ADMIN,
    Role.OWNER,
    Role.MANAGER,
    Role.CS,
    Role.MARKETING,
    Role.DOKTER,
    Role.KASIR,
  )
  @ApiOperation({
    summary: 'Get corporate MCU health analytics summary for HRD',
  })
  async getCompanySummary(
    @Query('companyName') companyName?: string,
    @Query('insuranceId') insuranceId?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
  ) {
    return this.mcuBatchService.getCompanySummary({
      companyName,
      insuranceId,
      dateFrom,
      dateTo,
    });
  }
}
