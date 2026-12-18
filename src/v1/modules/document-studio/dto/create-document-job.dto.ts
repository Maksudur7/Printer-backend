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
import { DocumentType } from '@prisma/client';

export class CreateDocumentJobDto {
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

  @IsNotEmpty({ message: 'ডকুমেন্ট টাইপ আবশ্যক' })
  @IsEnum(DocumentType, { message: 'সঠিক ডকুমেন্ট টাইপ দিন' })
  docType: DocumentType;

  @IsObject({ message: 'সঠিক ডাটা দিন' })
  docData: Record<string, any>;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(500)
  pageCount?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(10000)
  copyCount?: number = 1;

  @IsOptional()
  @IsBoolean()
  isColor?: boolean = false;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  paperSize?: string = 'A4';

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  unitPrice?: number = 5.0;

  /** Idempotency key (or Idempotency-Key header): retry returns the
   *  original result instead of creating a duplicate. */
  @IsOptional()
  @IsString()
  @MaxLength(128)
  clientRequestId?: string;
}
