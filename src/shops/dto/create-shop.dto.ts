import { IsString, IsNumber, IsOptional, Min, Max } from 'class-validator';

export class CreateShopDto {
  @IsString()
  name: string;

  @IsString()
  category: string;

  @IsNumber()
  @Min(-90)
  @Max(90)
  lat: number;

  @IsNumber()
  @Min(-180)
  @Max(180)
  lng: number;

  @IsString()
  ownerPhone: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1)
  commissionRate?: number;
}
