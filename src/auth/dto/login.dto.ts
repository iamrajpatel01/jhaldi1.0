import { IsEnum, IsNotEmpty, IsString } from 'class-validator';

export enum UserRole {
  CUSTOMER = 'customer',
  SHOP_OWNER = 'shop_owner',
  RIDER = 'rider',
  ADMIN = 'admin',
}

export class LoginDto {
  @IsString()
  @IsNotEmpty()
  phone: string;

  @IsEnum(UserRole)
  role: UserRole;
}
