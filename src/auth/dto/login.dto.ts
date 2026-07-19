import { IsEnum, IsNotEmpty, IsString } from 'class-validator';

export enum UserRole {
  CUSTOMER = 'CUSTOMER',
  SHOP_OWNER = 'SHOP_OWNER',
  RIDER = 'RIDER',
  ADMIN = 'ADMIN',
}

export class LoginDto {
  @IsString()
  @IsNotEmpty()
  phone: string;

  @IsEnum(UserRole)
  role: UserRole;
}
