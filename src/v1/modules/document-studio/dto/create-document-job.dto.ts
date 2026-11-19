import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsNumber,
  IsEnum,
  IsBoolean,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';
import { DocumentType } from '@prisma/client';

export class CreateDocumentJobDto {
  @IsNotEmpty({ message: 'কিওস্ক আইডি আবশ্যক' })
  @IsString()
  kioskId: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsString()
  name?: string;

  @IsNotEmpty({ message: 'ডকুমেন্ট টাইপ আবশ্যক' })
  @IsEnum(DocumentType, { message: 'সঠিক ডকুমেন্ট টাইপ দিন' })
  docType: DocumentType;

  @IsNotEmpty({ message: 'ডকুমেন্ট ডাটা আবশ্যক' })
  docData: Record<string, any>;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  pageCount?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  copyCount?: number = 1;

  @IsOptional()
  @IsBoolean()
  isColor?: boolean = false;

  @IsOptional()
  @IsString()
  paperSize?: string = 'A4';

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  unitPrice?: number = 5.0;
}
