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
  IsObject,
} from 'class-validator';
import { Type } from 'class-transformer';
import { DocumentType } from '@prisma/client';

export class CreateDocumentJobDto {
  @IsNotEmpty({ message: 'কিওস্ক আইডি আবশ্যক' })
  @IsString()
  @MaxLength(128)
  kioskId: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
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
}
