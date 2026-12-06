import { Controller, Get, Post, Body, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import type { Request } from 'express';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { PartnerService } from './partner.service';
import { PartnerReferralDto } from './dto/partner-referral.dto';

@ApiTags('B2B Partner Clinic Portal')
@ApiBearerAuth()
@Controller('api/v1/partner')
@UseGuards(JwtAuthGuard, RolesGuard)
export class PartnerController {
  constructor(private readonly partnerService: PartnerService) {}

  @Get('dashboard')
  @Roles(
    Role.KLINIK_PARTNER,
    Role.SUPER_ADMIN,
    Role.ADMIN,
    Role.OWNER,
    Role.MANAGER,
  )
  @ApiOperation({
    summary: 'Get partner clinic referral orders, sample progress & billing summary',
  })
  async getDashboard(
    @CurrentUser() user: { id: string; role: Role; clinicId?: string | null },
    @Query('clinicId') clinicId?: string,
  ) {
    return this.partnerService.getDashboard(user, clinicId);
  }

  @Post('referral-order')
  @Roles(
    Role.KLINIK_PARTNER,
    Role.SUPER_ADMIN,
    Role.ADMIN,
    Role.OWNER,
    Role.MANAGER,
  )
  @ApiOperation({
    summary: 'Create 1-step B2B referral order (Patient + Visit + Order) for partner clinic',
  })
  async createReferralOrder(
    @Body() dto: PartnerReferralDto,
    @CurrentUser() user: { id: string; role: Role; clinicId?: string | null },
    @Req() req: Request,
  ) {
    return this.partnerService.createReferralOrder(dto, user, req.ip);
  }
}
