import { IsNotEmpty, IsOptional, IsString, IsNumber, IsEnum, Min, Max, MaxLength } from 'class-validator';
import { Type } from 'class-transformer';
import { PaperType } from '@prisma/client';

export class ReprintPhotoJobDto {
  @IsNotEmpty({ message: 'কিওস্ক আইডি আবশ্যক' })
  @IsString()
  kioskId: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(100)
  copyCount?: number = 1;

  @IsOptional()
  @IsEnum(PaperType)
  paperType?: PaperType;

  @IsOptional()
  @IsString()
  printerName?: string;

  /** Idempotency key (or Idempotency-Key header): retry returns the
   *  original result instead of creating a duplicate. */
  @IsOptional()
  @IsString()
  @MaxLength(128)
  clientRequestId?: string;
}
