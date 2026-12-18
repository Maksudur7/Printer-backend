import { IsNotEmpty, IsOptional, IsString, Matches, IsEmail } from 'class-validator';
import { Transform } from 'class-transformer';
import {
  BD_PHONE_PATTERN,
  transformBdPhone,
  transformPin,
} from '../../../common/utils/phone.util';

export class CreateCustomerDto {
  // +880 / spaces / Bengali digits accepted, stored as 01XXXXXXXXX.
  @Transform(transformBdPhone)
  @IsNotEmpty({ message: 'মোবাইল নম্বর দেওয়া আবশ্যক' })
  @Matches(BD_PHONE_PATTERN, { message: 'সঠিক ১১ ডিজিটের মোবাইল নম্বর দিন' })
  phone: string;

  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsEmail({}, { message: 'সঠিক ইমেইল ঠিকানা দিন' })
  email?: string;

  @IsOptional()
  @Transform(transformPin)
  @Matches(/^\d{4}$/, { message: 'পিন অবশ্যই ৪ সংখ্যার হতে হবে' })
  pin?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}
