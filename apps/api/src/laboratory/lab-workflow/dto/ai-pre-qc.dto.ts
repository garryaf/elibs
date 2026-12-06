import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateNested,
} from 'class-validator';

export class DraftResultItemDto {
  @IsUUID('4')
  testId: string;

  @IsString()
  @MaxLength(200)
  resultValue: string;
}

export class AiPreQcDto {
  @ApiPropertyOptional({
    type: [DraftResultItemDto],
    description: 'Unsaved draft results currently entered by analyst',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => DraftResultItemDto)
  draftResults?: DraftResultItemDto[];
}
