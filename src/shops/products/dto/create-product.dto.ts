import { IsBoolean, IsNumber, IsOptional, IsString, MaxLength, Min } from 'class-validator';

export class CreateProductDto {
  // shopId is injected from the URL param (:shopId) by the controller — not sent in the body.
  // No decorator here intentionally: whitelist strips unknown fields only if they have decorators
  // on *other* properties; an undecorated required field is still carried through.
  shopId: string;

  @IsString()
  @MaxLength(150)
  name: string;

  @IsString()
  @MaxLength(50)
  category: string;

  @IsNumber()
  @Min(0)
  price: number;

  @IsNumber()
  @Min(0)
  @IsOptional()
  stock?: number;

  @IsBoolean()
  @IsOptional()
  inStock?: boolean;

  @IsString()
  @MaxLength(512)
  @IsOptional()
  photoUrl?: string;
}
