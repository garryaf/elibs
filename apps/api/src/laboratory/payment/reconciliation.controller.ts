import { Controller, Get, Post, Body, Query, Req, UseGuards, UseInterceptors } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { PaymentMethod, Role } from '@prisma/client';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { DataScopeInterceptor } from '../../common/interceptors/data-scope.interceptor';
import { ReconciliationService } from './reconciliation.service';
import { ReconcilePaymentsDto } from './dto/reconcile-payment.dto';

@ApiTags('Payment Reconciliation')
@ApiBearerAuth()
@Controller('api/v1/payments')
@UseGuards(JwtAuthGuard, RolesGuard)
@UseInterceptors(DataScopeInterceptor)
export class ReconciliationController {
  constructor(private readonly reconciliationService: ReconciliationService) {}

  @Get('reconciliation')
  @Roles(Role.ADMIN, Role.SUPER_ADMIN, Role.OWNER, Role.MANAGER, Role.KASIR)
  @ApiOperation({ summary: 'List payment components for cashier reconciliation' })
  async getReconciliationComponents(
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('paymentMethod') paymentMethod?: PaymentMethod,
    @Query('status') status?: string,
    @Query('search') search?: string,
    @Req() req?: any,
  ) {
    return this.reconciliationService.getReconciliationComponents({
      dateFrom,
      dateTo,
      paymentMethod,
      status,
      search,
      clinicId: req?.dataScope?.clinicId,
    });
  }

  @Post('reconcile')
  @Roles(Role.ADMIN, Role.SUPER_ADMIN, Role.OWNER, Role.MANAGER, Role.KASIR)
  @ApiOperation({ summary: 'Batch reconcile payment components' })
  async reconcilePayments(
    @Body() dto: ReconcilePaymentsDto,
    @CurrentUser() user: { id: string; role: Role },
  ) {
    return this.reconciliationService.reconcilePayments(dto, user.id);
  }
}
