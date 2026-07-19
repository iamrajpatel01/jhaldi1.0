import { IsString, IsNotEmpty, IsEnum, IsOptional } from 'class-validator';
import { UserRole } from '@prisma/client';

// Re-export so it can be referenced elsewhere
export { UserRole };

export class CreateUserDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsString()
  @IsNotEmpty()
  phone: string;

  @IsOptional()
  @IsEnum(UserRole)
  role?: UserRole; // Defaults to CUSTOMER if not provided (matches DB default)
}
