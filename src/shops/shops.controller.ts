import { Controller, Get, Post, Patch, Body, Param, Query, UseGuards } from '@nestjs/common';
import { ShopsService } from './shops.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { CreateShopDto } from './dto/create-shop.dto';
import { NearbyShopsDto } from './dto/nearby-shops.dto';

@Controller('shops')
export class ShopsController {
  constructor(private readonly shopsService: ShopsService) {}

  @UseGuards(JwtAuthGuard)
  @Post()
  create(@Body() dto: CreateShopDto) {
    return this.shopsService.create(dto);
  }

  // GET /shops/nearby?lat=27.7172&lng=85.3240&radiusMeters=3000
  // Defined before ':id' so Nest's router doesn't treat "nearby" as a shop ID.
  @Get('nearby')
  nearby(@Query() query: NearbyShopsDto) {
    return this.shopsService.findNearby(
      query.lat,
      query.lng,
      query.radiusMeters ?? 3000,
    );
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.shopsService.findOne(id);
  }

  // Admin-only: Activate a shop so it appears in GET /shops/nearby results.
  // Example: PATCH /shops/:id/status  body: {"status":"ACTIVE"}
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Patch(':id/status')
  updateStatus(
    @Param('id') id: string,
    @Body('status') status: string,
  ) {
    return this.shopsService.updateStatus(id, status);
  }

  @UseGuards(JwtAuthGuard)
  @Get(':id/orders')
  async getShopOrders(@Param('id') id: string) {
    return this.shopsService.getOrdersByShop(id);
  }
}
