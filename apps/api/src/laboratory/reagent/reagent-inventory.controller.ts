import {
  Controller,
  Get,
  Post,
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
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ReagentInventoryService } from './reagent-inventory.service';

@ApiTags('Reagent Inventory')
@ApiBearerAuth()
@Controller('api/v1/reagents/inventory')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ReagentInventoryController {
  constructor(private readonly reagentService: ReagentInventoryService) {}

  @Get()
  @Roles(
    Role.SUPER_ADMIN,
    Role.ADMIN,
    Role.OWNER,
    Role.MANAGER,
    Role.ANALIS,
    Role.DOKTER,
  )
  @ApiOperation({ summary: 'Get reagent inventory with expiry & low-stock alerts' })
  async getInventory() {
    return this.reagentService.getInventoryOverview();
  }

  @Post(':id/adjust')
  @Roles(Role.SUPER_ADMIN, Role.ADMIN, Role.MANAGER, Role.ANALIS)
  @ApiOperation({ summary: 'Restock or adjust reagent quantity & lot/expiry' })
  async adjustStock(
    @Param('id', ParseUUIDPipe) id: string,
    @Body()
    body: {
      delta: number;
      reason: string;
      lotNumber?: string;
      expiryDate?: string;
    },
    @CurrentUser() user: { id: string },
  ) {
    return this.reagentService.adjustStock(
      id,
      Number(body.delta) || 0,
      body.reason || 'Penyesuaian stok manual',
      user.id,
      body.lotNumber,
      body.expiryDate,
    );
  }
}
