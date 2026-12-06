import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  Req,
  Res,
  UseGuards,
  UseInterceptors,
  ParseUUIDPipe,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  ApiTags,
  ApiBearerAuth,
  ApiOperation,
  ApiProduces,
} from '@nestjs/swagger';
import * as express from 'express';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { PermissionGuard } from '../../common/guards/permission.guard';
import { RequirePermission } from '../../common/decorators/permission.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { DataScopeInterceptor } from '../../common/interceptors/data-scope.interceptor';
import { OrderService } from './order.service';
import { ClaimService } from './claim.service';
import { InsuranceRejectionService } from './insurance-rejection.service';
import { BarcodeService } from '../../common/barcode/barcode.service';
import { CreateOrderDto } from './dto/create-order.dto';
import { CancelOrderDto } from './dto/cancel-order.dto';
import { OrderQueryDto } from './dto/order-query.dto';
import {
  AddOrderInsuranceDto,
  UpdateOrderInsuranceDto,
} from './dto/manage-order-insurance.dto';
import {
  CreateBpjsOrderDetailDto,
  UpdateBpjsOrderDetailDto,
  VerifyBpjsDto,
} from './dto/bpjs-order-detail.dto';
import {
  SubmitClaimDto,
  ApproveClaimDto,
  RejectClaimDto,
} from './dto/claim.dto';
import { ProcessFallbackPaymentDto } from './dto/fallback-payment.dto';
import { OrderRecommendationDto } from './dto/order-recommendation.dto';
import { AiOrderRecommendationService } from './ai-order-recommendation.service';
import { VisitIdDeprecationInterceptor } from './interceptors/visit-id-deprecation.interceptor';

@ApiTags('Orders')
@ApiBearerAuth()
@Controller('api/v1/orders')
@UseInterceptors(DataScopeInterceptor)
export class OrderController {
  private readonly logger = new Logger(OrderController.name);

  constructor(
    private readonly orderService: OrderService,
    private readonly claimService: ClaimService,
    private readonly insuranceRejectionService: InsuranceRejectionService,
    private readonly barcodeService: BarcodeService,
    private readonly aiOrderRecommendationService: AiOrderRecommendationService,
  ) {}

  @Post('ai-recommendations')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermission('orders:create')
  @ApiOperation({
    summary:
      'AI Agent Harness: recommend bundle savings & complementary tests/panels',
  })
  async getAiRecommendations(
    @Body() dto: OrderRecommendationDto,
    @CurrentUser() user: { id: string; role: Role },
  ) {
    return this.aiOrderRecommendationService.recommend(dto, user.id);
  }

  @Post()
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @UseInterceptors(VisitIdDeprecationInterceptor)
  @RequirePermission('orders:create')
  @ApiOperation({ summary: 'Create a new lab order' })
  async create(
    @Body() dto: CreateOrderDto,
    @CurrentUser() user: { id: string; role: Role },
  ) {
    return this.orderService.create(dto, user.id);
  }

  @Post('preview-pricing')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermission('orders:create')
  @ApiOperation({
    summary: 'Preview pricing for tests before creating an order',
  })
  async previewPricing(
    @Body()
    body: {
      testIds: string[];
      clinicId?: string;
      insuranceId?: string;
    },
  ) {
    return this.orderService.previewPricing(
      body.testIds,
      body.clinicId,
      body.insuranceId,
    );
  }

  @Get()
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermission('orders:read')
  @ApiOperation({ summary: 'List orders with pagination and filters' })
  async findAll(@Query() query: OrderQueryDto, @Req() req: express.Request) {
    const clinicId = (req as any).dataScope?.clinicId;
    return this.orderService.findAll(query, clinicId);
  }

  // ─── Insurance Rejection Fallback Endpoints (static routes before :id) ─────

  @Get('overdue')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermission('orders:read')
  @ApiOperation({ summary: 'Get overdue orders for insurance fallback' })
  async getOverdueOrders() {
    return this.insuranceRejectionService.getOverdueOrders();
  }

  @Post('check-overdue')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermission('orders:admin')
  @ApiOperation({ summary: 'Check and mark overdue payments' })
  async checkOverduePayments() {
    return this.insuranceRejectionService.checkOverduePayments();
  }

  @Get('stats')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermission('orders:read')
  @ApiOperation({ summary: 'Get aggregated order statistics' })
  async getStats(@Req() req: express.Request) {
    const clinicId = (req as any).dataScope?.clinicId;
    return this.orderService.getStats(clinicId);
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermission('orders:read')
  @ApiOperation({ summary: 'Get order by ID' })
  async findById(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: express.Request,
  ) {
    const clinicId = (req as any).dataScope?.clinicId;
    return this.orderService.findById(id, clinicId);
  }

  @Get(':id/barcode.png')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermission('orders:read')
  @ApiOperation({ summary: 'Get barcode image on-demand as PNG stream' })
  @ApiProduces('image/png')
  async getBarcodeImage(
    @Param('id', ParseUUIDPipe) id: string,
    @Res() res: express.Response,
  ) {
    const order = await this.orderService.findBarcodeText(id);
    if (!order) {
      throw new NotFoundException('Order not found');
    }

    // Determine the barcode text to encode: prefer barcodeText, fall back to orderNumber
    const text = order.barcodeText ?? order.orderNumber;
    if (!text) {
      throw new NotFoundException(
        'Barcode text not available. Payment must be processed first.',
      );
    }

    const pngBuffer = await this.barcodeService.generateBuffer(text);

    res.set({
      'Content-Type': 'image/png',
      'Content-Length': pngBuffer.length.toString(),
      'Cache-Control': 'public, max-age=86400', // Cache for 24h since barcode is deterministic
    });
    res.send(pngBuffer);
  }

  @Post(':id/cancel')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermission('orders:cancel')
  @ApiOperation({ summary: 'Cancel an order' })
  async cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelOrderDto,
    @CurrentUser() user: { id: string; role: Role },
  ) {
    return this.orderService.cancel(id, dto, user.id);
  }

  // ─── Order Insurance Coverage Endpoints ────────────────────────────────────

  @Get(':id/insurances')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermission('orders:read')
  @ApiOperation({ summary: 'Get insurance records for an order' })
  async getOrderInsurances(@Param('id', ParseUUIDPipe) id: string) {
    return this.orderService.getOrderInsurances(id);
  }

  @Post(':id/insurances')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermission('orders:manage-insurance')
  @ApiOperation({ summary: 'Add insurance coverage to an order' })
  async addOrderInsurance(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddOrderInsuranceDto,
  ) {
    return this.orderService.addOrderInsurance(id, dto);
  }

  @Put('insurances/:insuranceId')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermission('orders:manage-insurance')
  @ApiOperation({ summary: 'Update order insurance record' })
  async updateOrderInsurance(
    @Param('insuranceId', ParseUUIDPipe) insuranceId: string,
    @Body() dto: UpdateOrderInsuranceDto,
  ) {
    return this.orderService.updateOrderInsurance(insuranceId, dto);
  }

  @Delete('insurances/:insuranceId')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermission('orders:manage-insurance')
  @ApiOperation({ summary: 'Remove insurance coverage from an order' })
  async removeOrderInsurance(
    @Param('insuranceId', ParseUUIDPipe) insuranceId: string,
  ) {
    return this.orderService.removeOrderInsurance(insuranceId);
  }

  // ─── BPJS Order Detail Endpoints ──────────────────────────────────────────

  @Get(':id/bpjs')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermission('orders:read')
  @ApiOperation({ summary: 'Get BPJS detail for an order' })
  async getBpjsDetail(@Param('id', ParseUUIDPipe) id: string) {
    return this.orderService.getBpjsDetail(id);
  }

  @Post(':id/bpjs')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermission('orders:manage-bpjs')
  @ApiOperation({ summary: 'Create BPJS detail for an order' })
  async createBpjsDetail(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateBpjsOrderDetailDto,
  ) {
    return this.orderService.createBpjsDetail(id, dto);
  }

  @Put(':id/bpjs')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermission('orders:manage-bpjs')
  @ApiOperation({ summary: 'Update BPJS detail for an order' })
  async updateBpjsDetail(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateBpjsOrderDetailDto,
  ) {
    return this.orderService.updateBpjsDetail(id, dto);
  }

  @Post(':id/bpjs/verify')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermission('orders:manage-bpjs')
  @ApiOperation({ summary: 'Verify BPJS eligibility for an order' })
  async verifyBpjs(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: VerifyBpjsDto,
    @CurrentUser() user: { id: string; role: Role },
  ) {
    return this.orderService.verifyBpjs(id, dto, user.id);
  }

  // ─── Claim Lifecycle Endpoints ─────────────────────────────────────────────

  @Get(':id/claims')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermission('orders:read')
  @ApiOperation({ summary: 'Get claim history for an order' })
  async getClaimHistory(@Param('id', ParseUUIDPipe) id: string) {
    return this.claimService.getClaimHistory(id);
  }

  @Post(':id/claims/submit')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermission('orders:manage-claims')
  @ApiOperation({ summary: 'Submit an insurance claim for an order' })
  async submitClaim(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SubmitClaimDto,
  ) {
    return this.claimService.submitClaim(dto);
  }

  @Put('claims/:claimId/review')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermission('orders:manage-claims')
  @ApiOperation({ summary: 'Mark claim as under review' })
  async reviewClaim(@Param('claimId', ParseUUIDPipe) claimId: string) {
    return this.claimService.reviewClaim(claimId);
  }

  @Put('claims/:claimId/approve')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermission('orders:manage-claims')
  @ApiOperation({ summary: 'Approve an insurance claim' })
  async approveClaim(
    @Param('claimId', ParseUUIDPipe) claimId: string,
    @Body() dto: ApproveClaimDto,
  ) {
    return this.claimService.approveClaim(claimId, dto);
  }

  @Put('claims/:claimId/partially-approve')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermission('orders:manage-claims')
  @ApiOperation({ summary: 'Partially approve an insurance claim' })
  async partiallyApproveClaim(
    @Param('claimId', ParseUUIDPipe) claimId: string,
    @Body() dto: ApproveClaimDto,
  ) {
    return this.claimService.partiallyApproveClaim(claimId, dto);
  }

  @Put('claims/:claimId/reject')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermission('orders:manage-claims')
  @ApiOperation({ summary: 'Reject an insurance claim' })
  async rejectClaim(
    @Param('claimId', ParseUUIDPipe) claimId: string,
    @Body() dto: RejectClaimDto,
  ) {
    const result = await this.claimService.rejectClaim(claimId, dto);

    // Trigger 72-hour cash fallback workflow after rejection
    try {
      await this.insuranceRejectionService.initiateClaimRejectionFallback(
        claimId,
      );
    } catch (error) {
      this.logger.warn(
        `Failed to initiate fallback workflow for claim ${claimId}: ${error.message}`,
      );
    }

    return result;
  }

  @Put('claims/:claimId/paid')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermission('orders:manage-claims')
  @ApiOperation({ summary: 'Mark insurance claim as paid' })
  async markClaimPaid(@Param('claimId', ParseUUIDPipe) claimId: string) {
    return this.claimService.markClaimPaid(claimId);
  }

  // ─── Fallback Payment Endpoint ─────────────────────────────────────────────

  @Post(':id/fallback-payment')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermission('orders:manage-claims')
  @ApiOperation({
    summary: 'Process cash fallback payment after insurance rejection',
  })
  async processFallbackPayment(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ProcessFallbackPaymentDto,
    @CurrentUser() user: { id: string; role: Role },
  ) {
    return this.insuranceRejectionService.processFallbackPayment(
      id,
      dto.amount,
      user.id,
      dto.reference,
      dto.notes,
    );
  }
}
