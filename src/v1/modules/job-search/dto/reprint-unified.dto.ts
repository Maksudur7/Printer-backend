import { IsNotEmpty, IsOptional, IsString, IsNumber, Min, Max, IsIn, MaxLength } from 'class-validator';
import { Type } from 'class-transformer';

export class ReprintUnifiedDto {
  @IsNotEmpty({ message: 'টোকেন আবশ্যক' })
  @IsString()
  token: string;

  @IsNotEmpty({ message: 'কিওস্ক আইডি আবশ্যক' })
  @IsString()
  kioskId: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(10000)
  copyCount?: number = 1;

  @IsOptional()
  @IsIn(['GLOSSY', 'MATTE', 'PLAIN'])
  paperType?: string;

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
