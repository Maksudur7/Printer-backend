import { IsBoolean, IsInt, IsNotEmpty, IsOptional, IsString, Matches, MaxLength, Min } from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { BD_PHONE_PATTERN, transformBdPhone } from '../../../common/utils/phone.util';

export class CreateOrderDto {
  @IsString()
  @IsNotEmpty()
  kioskId: string;

  @IsString()
  @IsOptional()
  userId?: string;

  @IsString()
  @IsOptional()
  userEmail?: string;

  // +880 / spaces / Bengali digits accepted, stored as 01XXXXXXXXX.
  @Transform(transformBdPhone)
  @Matches(BD_PHONE_PATTERN, { message: 'সঠিক ১১ ডিজিটের মোবাইল নম্বর দিন' })
  @IsOptional()
  userPhone?: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @IsOptional()
  pageCount?: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @IsOptional()
  copyCount?: number;

  @IsBoolean()
  @IsOptional()
  isColor?: boolean;

  @IsBoolean()
  @IsOptional()
  isDuplex?: boolean;

  @IsString()
  @IsOptional()
  orientation?: string;

  @IsString()
  @IsOptional()
  paperSize?: string;

  @IsString()
  @IsOptional()
  fitMode?: string;

  /** Idempotency key (or Idempotency-Key header): retry returns the
   *  original result instead of creating a duplicate. */
  @IsOptional()
  @IsString()
  @MaxLength(128)
  clientRequestId?: string;
}
