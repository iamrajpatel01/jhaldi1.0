import { IsEnum, IsNotEmpty, IsNumber, IsOptional, IsString, Matches, MaxLength, Min } from 'class-validator';
import { RiderStatus } from '@prisma/client';

export class CreateRiderDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name: string;

  @IsString()
  @IsNotEmpty()
  @Matches(/^(\+977)?9[678]\d{8}$/, { message: 'phone must be a valid Nepali mobile number' })
  phone: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(30)
  vehicleType: string;

  @IsOptional()
  @IsEnum(RiderStatus)
  status?: RiderStatus;

  @IsOptional()
  @IsNumber()
  currentLat?: number;

  @IsOptional()
  @IsNumber()
  currentLng?: number;
}
