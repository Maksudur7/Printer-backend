import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsNumber,
  IsEnum,
  IsBoolean,
  Min,
  Max,
  MaxLength,
  Matches,
  IsObject,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { BD_PHONE_PATTERN, transformBdPhone } from '../../../common/utils/phone.util';
import { DesignService } from '@prisma/client';

export class CreateDesignJobDto {
  @IsNotEmpty({ message: 'কিওস্ক আইডি আবশ্যক' })
  @IsString()
  @MaxLength(128)
  kioskId: string;

  // +880 / spaces / Bengali digits accepted, stored as 01XXXXXXXXX.
  @IsOptional()
  @Transform(transformBdPhone)
  @Matches(BD_PHONE_PATTERN, { message: 'সঠিক ১১ ডিজিটের মোবাইল নম্বর দিন' })
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  name?: string;

  @IsNotEmpty({ message: 'টেমপ্লেট আইডি আবশ্যক' })
  @IsString()
  @MaxLength(128)
  templateId: string;

  @IsNotEmpty({ message: 'টেমপ্লেট নাম আবশ্যক' })
  @IsString()
  @MaxLength(200)
  templateName: string;

  @IsNotEmpty({ message: 'সার্ভিস টাইপ আবশ্যক' })
  @IsEnum(DesignService, { message: 'সঠিক ডিজাইন সার্ভিস টাইপ দিন' })
  serviceType: DesignService;

  @IsObject({ message: 'সঠিক ডাটা দিন' })
  designData: Record<string, any>;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  paperSize?: string = 'A4';

  @IsOptional()
  @IsBoolean()
  isDoubleSide?: boolean = false;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(10000)
  copyCount?: number = 100;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  unitPrice?: number = 2.5;

  /** Idempotency key (or Idempotency-Key header): retry returns the
   *  original result instead of creating a duplicate. */
  @IsOptional()
  @IsString()
  @MaxLength(128)
  clientRequestId?: string;
}
