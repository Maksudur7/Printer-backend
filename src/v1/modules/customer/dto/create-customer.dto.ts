import { IsNotEmpty, IsOptional, IsString, Matches, IsEmail } from 'class-validator';

export class CreateCustomerDto {
  @IsNotEmpty({ message: 'মোবাইল নম্বর দেওয়া আবশ্যক' })
  @IsString()
  phone: string;

  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsEmail({}, { message: 'সঠিক ইমেইল ঠিকানা দিন' })
  email?: string;

  @IsOptional()
  @Matches(/^\d{4}$/, { message: 'পিন অবশ্যই ৪ সংখ্যার হতে হবে' })
  pin?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}
