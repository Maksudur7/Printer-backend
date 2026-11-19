import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class SearchCustomerDto {
  @IsNotEmpty({ message: 'সার্চ কুয়েরি দেওয়া আবশ্যক' })
  @IsString()
  query: string;

  @IsOptional()
  page?: number;

  @IsOptional()
  limit?: number;
}
