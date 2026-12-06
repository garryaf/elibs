import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsUUID,
  Max,
  Min,
} from 'class-validator';

export class OrderRecommendationDto {
  @ApiProperty({ type: [String], description: 'Selected individual test IDs' })
  @IsArray()
  @IsUUID('4', { each: true })
  @ArrayMaxSize(100)
  testIds: string[];

  @ApiPropertyOptional({
    type: [String],
    description: 'Selected panel IDs',
  })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  @ArrayMaxSize(30)
  panelIds?: string[];

  @ApiPropertyOptional({ description: 'Patient age in years (anonymized)' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(150)
  ageYears?: number;

  @ApiPropertyOptional({ enum: ['MALE', 'FEMALE'] })
  @IsOptional()
  @IsEnum(['MALE', 'FEMALE'])
  gender?: 'MALE' | 'FEMALE';
}
