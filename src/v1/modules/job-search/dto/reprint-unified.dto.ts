import { IsNotEmpty, IsOptional, IsString, IsNumber, Min } from 'class-validator';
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
  copyCount?: number = 1;

  @IsOptional()
  @IsString()
  paperType?: string;

  @IsOptional()
  @IsString()
  printerName?: string;
}
