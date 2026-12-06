import {
  IsArray,
  IsDateString,
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateIf,
  ValidateNested,
  ArrayMinSize,
  ArrayMaxSize,
} from 'class-validator';
import { Type } from 'class-transformer';
import { Gender, OrderPriority, PaymentMethod } from '@prisma/client';

export class McuParticipantDto {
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
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  address?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  employeeId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  department?: string;
}

export class McuBatchRegisterDto {
  @IsOptional()
  @IsString()
  @MaxLength(255)
  companyName?: string;

  @IsEnum(PaymentMethod)
  paymentMethod: PaymentMethod;

  @IsOptional()
  @IsUUID()
  insuranceId?: string;

  @ValidateIf((o) => !o.testIds || o.testIds.length === 0)
  @IsArray()
  @ArrayMinSize(1, {
    message: 'Minimal pilih 1 panel atau pemeriksaan MCU',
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

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => McuParticipantDto)
  participants: McuParticipantDto[];
}
