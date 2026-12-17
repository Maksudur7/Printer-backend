import {
  IsBoolean,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';

export class CreateTemplateJobDto {
  @IsNotEmpty({ message: 'কিওস্ক আইডি আবশ্যক' })
  @IsString()
  @MaxLength(128)
  kioskId: string;

  /** Template library slug — the server loads the active template and
   *  snapshots it; the client never supplies body/style/price. */
  @IsNotEmpty({ message: 'টেমপ্লেট বেছে নিন' })
  @IsString()
  @MaxLength(160)
  slug: string;

  /** Customer field values, validated against the template schema. */
  @IsObject({ message: 'সঠিক তথ্য দিন' })
  values: Record<string, any>;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  name?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(1000)
  copyCount?: number = 1;

  @IsOptional()
  @IsBoolean()
  isColor?: boolean = false;

  /** Idempotency key: a retried submit returns the existing job. */
  @IsOptional()
  @IsString()
  @MaxLength(128)
  clientRequestId?: string;
}

export class ReprintTemplateJobDto {
  @IsOptional()
  @IsString()
  @MaxLength(128)
  kioskId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(1000)
  copyCount?: number;
}
