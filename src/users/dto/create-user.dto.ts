import { IsString, IsNotEmpty, IsEnum, IsOptional, Matches } from 'class-validator';
import { UserRole } from '@prisma/client';

// Re-export so it can be referenced elsewhere
export { UserRole };

export class CreateUserDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsString()
  @IsNotEmpty()
  @Matches(/^(\+977)?9[678]\d{8}$/, { message: 'phone must be a valid Nepali mobile number' })
  phone: string;

  @IsOptional()
  @IsEnum(UserRole)
  role?: UserRole; // Defaults to CUSTOMER if not provided (matches DB default)
}
