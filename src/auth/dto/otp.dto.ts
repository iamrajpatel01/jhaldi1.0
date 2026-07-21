import { IsEmail, IsNotEmpty, IsOptional, IsString, Matches, ValidateIf } from 'class-validator';

export class SendOtpDto {
  @ValidateIf((o) => !o.phone)
  @IsEmail({}, { message: 'Invalid email address' })
  @IsNotEmpty()
  email?: string;

  @ValidateIf((o) => !o.email)
  @IsString()
  @Matches(/^(\+977)?9[678]\d{8}$/, { message: 'Must be a valid Nepali mobile number' })
  @IsNotEmpty()
  phone?: string;

  @IsOptional()
  @IsString()
  role?: string = 'CUSTOMER';
}

export class VerifyOtpDto extends SendOtpDto {
  @IsString()
  @IsNotEmpty()
  otp: string;
}
