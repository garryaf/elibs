import {
  Controller,
  Get,
  Post,
  Put,
  Param,
  Body,
  UseGuards,
  ParseUUIDPipe,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { SatusehatService } from './satusehat.service';

@ApiTags('SATUSEHAT FHIR R4')
@ApiBearerAuth()
@Controller('api/v1/satusehat')
@UseGuards(JwtAuthGuard, RolesGuard)
export class SatusehatController {
  constructor(private readonly satusehatService: SatusehatService) {}

  @Get('config')
  @Roles(Role.SUPER_ADMIN, Role.ADMIN, Role.OWNER)
  @ApiOperation({ summary: 'Get SATUSEHAT clinic configuration (masked)' })
  async getConfig() {
    return this.satusehatService.getConfig();
  }

  @Put('config')
  @Roles(Role.SUPER_ADMIN, Role.ADMIN, Role.OWNER)
  @ApiOperation({ summary: 'Update SATUSEHAT clinic credentials & environment' })
  async updateConfig(
    @Body()
    body: {
      clinicId?: string;
      satusehatOrgId: string;
      satusehatClientId: string;
      satusehatClientSecret?: string;
      satusehatEnv: 'SANDBOX' | 'PRODUCTION';
    },
  ) {
    return this.satusehatService.updateConfig(body);
  }

  @Post('test-connection')
  @Roles(Role.SUPER_ADMIN, Role.ADMIN, Role.OWNER)
  @ApiOperation({ summary: 'Test OAuth2 token exchange with SATUSEHAT' })
  async testConnection() {
    return this.satusehatService.testConnection();
  }

  @Get('status')
  @Roles(
    Role.SUPER_ADMIN,
    Role.ADMIN,
    Role.OWNER,
    Role.MANAGER,
    Role.DOKTER,
    Role.ANALIS,
  )
  @ApiOperation({ summary: 'Get SATUSEHAT sync summary and recent orders' })
  async getSyncOverview() {
    return this.satusehatService.getSyncOverview();
  }

  @Post('sync/:orderId')
  @Roles(
    Role.SUPER_ADMIN,
    Role.ADMIN,
    Role.OWNER,
    Role.MANAGER,
    Role.DOKTER,
    Role.ANALIS,
  )
  @ApiOperation({ summary: 'Sync or retry an approved order to SATUSEHAT' })
  async syncOrder(@Param('orderId', ParseUUIDPipe) orderId: string) {
    return this.satusehatService.syncOrderToSatusehat(orderId);
  }
}
