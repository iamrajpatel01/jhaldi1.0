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

  // 2. Spatial Dispatch Algorithm — PostGIS (matches ShopsService accuracy)
  // radiusMeters: search radius in real meters (default 5 km = 5000 m)
  async findNearestRiders(lat: number, lng: number, radiusMeters: number = 5000) {
    // ST_DWithin on geography type measures in real meters, not degrees,
    // giving true geodetic accuracy — identical to how findNearby() works for shops.
    const nearestRiders = await this.prisma.$queryRaw<
      Array<{
        id: string;
        name: string;
        phone: string;
        vehicle_type: string;
        status: string;
        current_lat: number;
        current_lng: number;
        distanceMeters: number;
      }>
    >`
      SELECT
        id, name, phone, vehicle_type, status, current_lat, current_lng,
        ST_Distance(
          ST_MakePoint(current_lng, current_lat)::geography,
          ST_MakePoint(${lng}::double precision, ${lat}::double precision)::geography
        ) AS "distanceMeters"
      FROM riders
      WHERE status = 'AVAILABLE'
        AND current_lat IS NOT NULL
        AND current_lng IS NOT NULL
        AND ST_DWithin(
          ST_MakePoint(current_lng, current_lat)::geography,
          ST_MakePoint(${lng}::double precision, ${lat}::double precision)::geography,
          ${radiusMeters}
        )
      ORDER BY "distanceMeters" ASC
      LIMIT 5;
    `;

    return nearestRiders;
  }
}
