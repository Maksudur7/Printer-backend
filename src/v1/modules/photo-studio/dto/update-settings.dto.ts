import {
  IsOptional,
  IsString,
  IsNumber,
  IsEnum,
  IsBoolean,
  Min,
  Max,
} from 'class-validator';
import { Type } from 'class-transformer';
import { PaperType } from '@prisma/client';

export class UpdateSettingsDto {
  @IsOptional()
  @IsString()
  bgColor?: string;

  @IsOptional()
  @IsString()
  layoutPreset?: string;

  @IsOptional()
  @IsString()
  govtPreset?: string;

  @IsOptional()
  @IsString()
  suitType?: string;

  @IsOptional()
  @IsString()
  photoCategory?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  customWidthMm?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  customHeightMm?: number;

  @IsOptional()
  @IsString()
  sheetSize?: string;

  @IsOptional()
  @IsBoolean()
  autoCorrect?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-50)
  @Max(50)
  brightness?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-50)
  @Max(50)
  contrast?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-50)
  @Max(50)
  saturation?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-50)
  @Max(50)
  sharpness?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-50)
  @Max(50)
  smoothing?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  copyCount?: number;

  @IsOptional()
  @IsEnum(PaperType)
  paperType?: PaperType;

  @IsOptional()
  @IsString()
  printerName?: string;

  @IsOptional()
  @IsBoolean()
  triggerProcess?: boolean = true;
}
