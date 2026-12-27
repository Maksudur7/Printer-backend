import {
  IsOptional,
  IsString,
  IsNumber,
  IsEnum,
  IsBoolean,
  IsIn,
  Matches,
  Min,
  Max,
} from 'class-validator';
import { Type, Transform } from 'class-transformer';
import { PaperType } from '@prisma/client';
import {
  PHOTO_PRESETS,
  PHOTO_TYPES,
  BACKDROP_STYLES,
  PHOTO_PAPERS,
} from '../studio-pricing';

export class UpdateSettingsDto {
  @IsOptional()
  @Matches(/^#[0-9A-Fa-f]{6}$/, { message: 'bgColor must be a #RRGGBB hex color' })
  bgColor?: string;

  @IsOptional()
  @IsString()
  layoutPreset?: string;

  @IsOptional()
  @IsString()
  govtPreset?: string;

  @IsOptional()
  // Built-in names, or an uploaded suit as "custom-<uuid>".
  @Matches(/^(none|male_blazer|female_blazer|blazer|sharee|panjabi|custom-[0-9a-f-]{36})$/)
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
  @Max(100)
  copyCount?: number;

  @IsOptional()
  @IsEnum(PaperType)
  paperType?: PaperType;

  @IsOptional()
  @IsString()
  printerName?: string;

  @IsOptional()
  @Transform(({ value }) =>
    value === undefined ? value : value === true || value === 'true',
  )
  @IsBoolean()
  triggerProcess?: boolean = true;

  // Frontend photo-studio vocabulary (same mapping as create).
  @IsOptional()
  @IsIn(PHOTO_PRESETS as unknown as string[])
  preset?: string;

  @IsOptional()
  @IsIn(PHOTO_TYPES as unknown as string[])
  photoType?: string;

  @IsOptional()
  @IsIn(BACKDROP_STYLES as unknown as string[])
  backdropStyle?: string;

  @IsOptional()
  @IsIn(PHOTO_PAPERS as unknown as string[])
  paper?: string;
}
