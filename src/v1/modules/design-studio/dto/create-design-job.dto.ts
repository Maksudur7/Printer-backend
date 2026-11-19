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
import { DesignService } from '@prisma/client';

export class CreateDesignJobDto {
  @IsNotEmpty({ message: 'কিওস্ক আইডি আবশ্যক' })
  @IsString()
  kioskId: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsString()
  name?: string;

  @IsNotEmpty({ message: 'টেমপ্লেট আইডি আবশ্যক' })
  @IsString()
  templateId: string;

  @IsNotEmpty({ message: 'টেমপ্লেট নাম আবশ্যক' })
  @IsString()
  templateName: string;

  @IsNotEmpty({ message: 'সার্ভিস টাইপ আবশ্যক' })
  @IsEnum(DesignService, { message: 'সঠিক ডিজাইন সার্ভিস টাইপ দিন' })
  serviceType: DesignService;

  @IsNotEmpty({ message: 'ডিজাইন ডাটা আবশ্যক' })
  designData: Record<string, any>;

  @IsOptional()
  @IsString()
  paperSize?: string = 'A4';

  @IsOptional()
  @IsBoolean()
  isDoubleSide?: boolean = false;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  copyCount?: number = 100;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  unitPrice?: number = 2.5;
}
