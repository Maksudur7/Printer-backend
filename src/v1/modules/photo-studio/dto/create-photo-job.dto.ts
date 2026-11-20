import {
  IsNotEmpty,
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

export class CreatePhotoJobDto {
  @IsNotEmpty({ message: 'কিওস্ক আইডি প্রদান করা আবশ্যক' })
  @IsString()
  kioskId: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  bgColor?: string = '#FFFFFF';

  @IsOptional()
  @IsString()
  layoutPreset?: string = '4_passport';

  @IsOptional()
  @IsString()
  govtPreset?: string;

  @IsOptional()
  @IsString()
  suitType?: string;

  @IsOptional()
  @IsString()
  photoCategory?: string = 'passport';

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
  sheetSize?: string = '4R';

  @IsOptional()
  @IsBoolean()
  autoCorrect?: boolean = true;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-50)
  @Max(50)
  brightness?: number = 0;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-50)
  @Max(50)
  contrast?: number = 0;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-50)
  @Max(50)
  saturation?: number = 0;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-50)
  @Max(50)
  sharpness?: number = 0;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-50)
  @Max(50)
  smoothing?: number = 0;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  copyCount?: number = 1;

  @IsOptional()
  @IsEnum(PaperType)
  paperType?: PaperType = PaperType.GLOSSY;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  unitPrice?: number = 20.0;

  @IsOptional()
  @IsString()
  printerName?: string;
}
