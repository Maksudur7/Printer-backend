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
import { DesignService } from '@prisma/client';

export class CreateDesignJobDto {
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
}
