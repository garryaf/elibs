import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class IngestMessageDto {
  @IsString()
  @MinLength(5)
  @MaxLength(200000)
  rawMessage: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  analyzerCode?: string;
}
