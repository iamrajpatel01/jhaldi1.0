import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateShopDto } from './dto/create-shop.dto';

@Injectable()
export class ShopsService {
  constructor(private prisma: PrismaService) {}

  create(dto: CreateShopDto) {
    return this.prisma.shop.create({ data: dto });
  }

  findOne(id: string) {
    return this.prisma.shop.findUnique({
      where: { id },
      include: { products: true },
    });
  }

  updateStatus(id: string, status: string) {
    return this.prisma.shop.update({
      where: { id },
      data: { status: status as any },
    });
  }

  // Add this method to retrieve all orders for a specific shop
  async getOrdersByShop(shopId: string) {
    return this.prisma.order.findMany({
      where: { shopId },
      include: {
        items: true, // Includes the individual order items (productId, qty, etc.)
      },
      orderBy: { createdAt: 'desc' }, // Displays the newest orders at the top of the dashboard
    });
  }

  // The one query that actually matters on day one: "which shops can serve
  // this customer right now, closest first?" This is raw SQL because Prisma
  // has no native PostGIS type — every other method in this service can
  // stay ordinary Prisma calls. ST_DWithin uses the geography type, so
  // distances here are in real meters, not degrees of lat/lng.
  async findNearby(lat: number, lng: number, radiusMeters: number) {
    return this.prisma.$queryRaw<
      Array<{
        id: string;
        name: string;
        category: string;
        lat: number;
        lng: number;
        distanceMeters: number;
      }>
    >`
      SELECT
        id, name, category, lat, lng,
        ST_Distance(
          ST_MakePoint(lng, lat)::geography,
          ST_MakePoint(${lng}::double precision, ${lat}::double precision)::geography
        ) AS "distanceMeters"
      FROM shops
      WHERE status = 'ACTIVE'
        AND ST_DWithin(
          ST_MakePoint(lng, lat)::geography,
          ST_MakePoint(${lng}::double precision, ${lat}::double precision)::geography,
          ${radiusMeters}
        )
      ORDER BY "distanceMeters" ASC
      LIMIT 20;
    `;
  }
}
