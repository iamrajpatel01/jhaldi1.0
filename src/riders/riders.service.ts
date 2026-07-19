import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { UpdateLocationDto } from './dto/update-location.dto';
import { CreateRiderDto } from './dto/create-rider.dto';

@Injectable()
export class RidersService {
  constructor(private readonly prisma: PrismaService) {}

  // Create a new rider
  async create(dto: CreateRiderDto) {
    const existing = await this.prisma.rider.findUnique({ where: { phone: dto.phone } });
    if (existing) throw new ConflictException('A rider with this phone number already exists');

    return this.prisma.rider.create({
      data: {
        name: dto.name,
        phone: dto.phone,
        vehicleType: dto.vehicleType,
        status: dto.status,
        currentLat: dto.currentLat,
        currentLng: dto.currentLng,
      },
    });
  }

  // 1. Update the rider's live ping
  async updateLocation(id: string, dto: UpdateLocationDto) {
    const rider = await this.prisma.rider.update({
      where: { id },
      data: {
        currentLat: dto.lat,
        currentLng: dto.lng,
      },
    });
    return rider;
  }

  async updateStatus(id: string, status: string) {
    return this.prisma.rider.update({
      where: { id },
      data: { status: status as any }, // casting to any to handle enum mapping cleanly for now
    });
  }

  // 2. The Spatial Dispatch Algorithm (Haversine Formula)
  async findNearestRiders(lat: number, lng: number, radiusKm: number = 5) {
    // We wrap the math in a subquery so we can filter by the calculated distance.
    // Column names use the actual DB snake_case names from @map() in the schema.
    const nearestRiders = await this.prisma.$queryRaw`
      SELECT * FROM (
        SELECT id, name, phone, vehicle_type, status, current_lat, current_lng,
        (
          6371 * acos(
            cos(radians(${lat}::float)) *
            cos(radians(current_lat::float)) *
            cos(radians(current_lng::float) - radians(${lng}::float)) +
            sin(radians(${lat}::float)) *
            sin(radians(current_lat::float))
          )
        ) AS distance
        FROM riders
        WHERE status = 'AVAILABLE'
          AND current_lat IS NOT NULL
          AND current_lng IS NOT NULL
      ) AS "RiderDistances"
      WHERE distance <= ${radiusKm}
      ORDER BY distance ASC
      LIMIT 5;
    `;

    return nearestRiders;
  }
}
