import { Type } from 'class-transformer';
import { IsNumber, IsOptional, Min, Max } from 'class-validator';

// Query-string params arrive as strings; @Type(() => Number) is what makes
// ValidationPipe's `transform: true` actually coerce "27.71" into 27.71.
export class NearbyShopsDto {
  @Type(() => Number)
  @IsNumber()
  @Min(-90)
  @Max(90)
  lat: number;

  @Type(() => Number)
  @IsNumber()
  @Min(-180)
  @Max(180)
  lng: number;

  @Type(() => Number)
  @IsOptional()
  @IsNumber()
  @Min(100)
  @Max(20000)
  radiusMeters?: number = 3000;
}
