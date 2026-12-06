import {
  Controller,
  Post,
  Put,
  Get,
  Param,
  Body,
  Query,
  UseGuards,
  UseInterceptors,
  Req,
  ParseUUIDPipe,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { DataScopeInterceptor } from '../../common/interceptors/data-scope.interceptor';
import { LabWorkflowService } from './lab-workflow.service';
import { AiPreQcService } from './ai-pre-qc.service';
import { AiPreQcDto } from './dto/ai-pre-qc.dto';
import { ConfirmSampleDto } from './dto/confirm-sample.dto';
import { EnterResultsDto } from './dto/enter-results.dto';
import { VerifyResultsDto } from './dto/verify-results.dto';
import { ApproveOrderDto } from './dto/approve-order.dto';

@ApiTags('Lab Workflow')
@ApiBearerAuth()
@Controller('api/v1/lab')
@UseInterceptors(DataScopeInterceptor)
export class LabWorkflowController {
  constructor(
    private readonly labWorkflowService: LabWorkflowService,
    private readonly aiPreQcService: AiPreQcService,
  ) {}

  @Post(':orderId/sample')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SAMPLING, Role.ADMIN, Role.SUPER_ADMIN)
  @ApiOperation({ summary: 'Confirm sample collection for an order' })
  async confirmSample(
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() dto: ConfirmSampleDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.labWorkflowService.confirmSample(orderId, dto, user.id);
  }

  @Get('queue')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SAMPLING, Role.ANALIS, Role.ADMIN, Role.SUPER_ADMIN)
  @ApiOperation({ summary: 'Get lab processing queue' })
  async getQueue(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('search') search?: string,
    @Query('status') status?: string,
    @Req() req?: any,
  ) {
    const clinicId = req?.dataScope?.clinicId;
    return this.labWorkflowService.getQueue(
      page ? parseInt(page, 10) : 1,
      limit ? parseInt(limit, 10) : 20,
      clinicId,
      search,
      status,
    );
  }

  @Get('approval-queue')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.DOKTER, Role.SUPER_ADMIN, Role.ADMIN, Role.OWNER, Role.MANAGER)
  @ApiOperation({ summary: 'Get doctor approval queue' })
  async getApprovalQueue(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('search') search?: string,
    @Req() req?: any,
  ) {
    const clinicId = req?.dataScope?.clinicId;
    return this.labWorkflowService.getApprovalQueue(
      page ? parseInt(page, 10) : 1,
      limit ? parseInt(limit, 10) : 20,
      clinicId,
      search,
    );
  }

  @Get('queue/stats')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SAMPLING, Role.ANALIS, Role.ADMIN, Role.SUPER_ADMIN)
  @ApiOperation({ summary: 'Get lab queue counts per status' })
  async getQueueStats(@Req() req?: any) {
    const clinicId = req?.dataScope?.clinicId;
    return this.labWorkflowService.getQueueStats(clinicId);
  }

  @Get('queue/history')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SAMPLING, Role.ANALIS, Role.DOKTER, Role.ADMIN, Role.SUPER_ADMIN)
  @ApiOperation({ summary: 'Get lab queue history with date range filter' })
  async getQueueHistory(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('search') search?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('status') status?: string,
    @Req() req?: any,
  ) {
    const clinicId = req?.dataScope?.clinicId;
    return this.labWorkflowService.getQueueHistory(
      page ? parseInt(page, 10) : 1,
      limit ? parseInt(limit, 10) : 10,
      clinicId,
      search,
      dateFrom,
      dateTo,
      status,
    );
  }

  @Get('queue/my-workload')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SAMPLING, Role.ANALIS, Role.DOKTER, Role.ADMIN, Role.SUPER_ADMIN)
  @ApiOperation({ summary: 'Get workload summary for current user today' })
  async getMyWorkload(@CurrentUser() user: { id: string }, @Req() req?: any) {
    const clinicId = req?.dataScope?.clinicId;
    return this.labWorkflowService.getMyWorkload(user.id, clinicId);
  }

  @Post(':orderId/recall')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.DOKTER, Role.ADMIN, Role.SUPER_ADMIN)
  @ApiOperation({
    summary: 'Recall an approved order back to IN_ANALYSIS for correction',
  })
  async recallOrder(
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() body: { reason: string },
    @CurrentUser() user: { id: string },
  ) {
    return this.labWorkflowService.recallOrder(orderId, body.reason, user.id);
  }

  @Put(':orderId/results')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ANALIS, Role.ADMIN, Role.SUPER_ADMIN)
  @ApiOperation({ summary: 'Enter test results for an order' })
  async enterResults(
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() dto: EnterResultsDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.labWorkflowService.enterResults(orderId, dto, user.id);
  }

  @Get('tat-alerts')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(
    Role.ANALIS,
    Role.DOKTER,
    Role.ADMIN,
    Role.SUPER_ADMIN,
    Role.MANAGER,
    Role.OWNER,
  )
  @ApiOperation({ summary: 'Get active TAT-escalated orders for dashboard alerts' })
  async getTatAlerts(@Query('clinicId') clinicId?: string, @Req() req?: any) {
    return this.labWorkflowService.getTatOverdueAlerts(
      req?.dataScope?.clinicId || clinicId,
    );
  }

  @Get(':orderId/delta-check')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ANALIS, Role.DOKTER, Role.ADMIN, Role.SUPER_ADMIN)
  @ApiOperation({ summary: 'Get delta check comparison with previous results' })
  async getDeltaCheck(@Param('orderId', ParseUUIDPipe) orderId: string) {
    return this.labWorkflowService.getDeltaCheck(orderId);
  }

  @Get(':orderId/draft-interpretation')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.DOKTER, Role.ANALIS, Role.ADMIN, Role.SUPER_ADMIN)
  @ApiOperation({
    summary: 'Generate rule-based clinical interpretation draft from abnormal flags & delta check',
  })
  async getDraftInterpretation(@Param('orderId', ParseUUIDPipe) orderId: string) {
    return this.labWorkflowService.generateDraftInterpretation(orderId);
  }

  @Post(':orderId/ai-pre-qc')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ANALIS, Role.DOKTER, Role.ADMIN, Role.SUPER_ADMIN)
  @ApiOperation({
    summary:
      'AI Agent Harness: Pre-QC & Delta Check assistant for analysts before verification',
  })
  async runAiPreQc(
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() dto: AiPreQcDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.aiPreQcService.analyzeOrder(orderId, user.id, dto);
  }

  @Post(':orderId/verify')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ANALIS, Role.ADMIN, Role.SUPER_ADMIN)
  @ApiOperation({ summary: 'Verify test results (analyst verification)' })
  async verifyResults(
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() dto: VerifyResultsDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.labWorkflowService.verifyResults(orderId, dto, user.id);
  }

  @Post(':orderId/approve')
  @UseGuards(JwtAuthGuard, RolesGuard)
  // Clinical safety decision: ADMIN can VIEW approval queue (see getApprovalQueue)
  // but CANNOT approve results. Only licensed doctors (DOKTER) may approve.
  // See: USER-MANUAL Section 8 — ADMIN role limited to queue visibility only.
  @Roles(Role.DOKTER, Role.SUPER_ADMIN)
  @ApiOperation({ summary: 'Approve test results (doctor approval)' })
  async approveOrder(
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() dto: ApproveOrderDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.labWorkflowService.approveOrder(orderId, dto, user.id);
  }
}
