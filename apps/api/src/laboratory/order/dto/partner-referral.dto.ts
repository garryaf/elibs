import {
  IsArray,
  IsDateString,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateIf,
  ArrayMinSize,
} from 'class-validator';
import { Gender, OrderPriority, PaymentMethod } from '@prisma/client';

export class PartnerReferralDto {
  @IsOptional()
  @IsUUID()
  clinicId?: string;

  @IsString()
  @Matches(/^\d{16}$/, { message: 'NIK must be exactly 16 digits' })
  nik: string;

  @IsString()
  @MaxLength(255)
  name: string;

  @IsDateString()
  dateOfBirth: string;

  @IsEnum(Gender)
  gender: Gender;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  phone?: string;

  @IsOptional()
  @IsEnum(PaymentMethod)
  paymentMethod?: PaymentMethod;

  @ValidateIf((o) => !o.testIds || o.testIds.length === 0)
  @IsArray()
  @ArrayMinSize(1, {
    message: 'Minimal pilih 1 panel atau pemeriksaan rujukan',
  })
  @IsUUID('4', { each: true })
  panelIds?: string[];

  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  testIds?: string[];

  @IsOptional()
  @IsEnum(OrderPriority)
  priority?: OrderPriority;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}
