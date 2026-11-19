import { IsNotEmpty, IsOptional, IsString, IsNumber, Min } from 'class-validator';
import { Type } from 'class-transformer';

export class ReprintDocumentJobDto {
  @IsNotEmpty({ message: 'কিওস্ক আইডি আবশ্যক' })
  @IsString()
  kioskId: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  copyCount?: number;
}
