import { IsString, IsNotEmpty, IsArray, ValidateNested, IsNumber, Min, IsEnum, Matches } from 'class-validator';
import { Type } from 'class-transformer';

class OrderItemDto {
  @IsString()
  @IsNotEmpty()
  productId: string;

  @IsNumber()
  @Min(1)
  qty: number;
}

export class CreateOrderDto {
  @IsString()
  @IsNotEmpty()
  customerId: string;

  @IsString()
  @IsNotEmpty()
  shopId: string;

  @IsEnum(['CASH', 'ESEWA', 'KHALTI'], { message: 'paymentMethod must be CASH, ESEWA, or KHALTI' })
  paymentMethod: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => OrderItemDto)
  items: OrderItemDto[];
}
