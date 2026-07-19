import { Controller, Get, Post, Patch, Body, Param, Query, UseGuards } from '@nestjs/common';
import { RidersService } from './riders.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { UpdateLocationDto } from './dto/update-location.dto';
import { CreateRiderDto } from './dto/create-rider.dto';

@Controller('riders')
export class RidersController {
  constructor(private readonly ridersService: RidersService) {}

  @Post()
  async create(@Body() createRiderDto: CreateRiderDto) {
    return this.ridersService.create(createRiderDto);
  }

  // GET /riders/nearest?lat=27.7172&lng=85.3240&radiusMeters=5000
  @Get('nearest')
  async getNearestRiders(
    @Query('lat') lat: string,
    @Query('lng') lng: string,
    @Query('radiusMeters') radiusMeters?: string,
  ) {
    return this.ridersService.findNearestRiders(
      parseFloat(lat),
      parseFloat(lng),
      radiusMeters ? parseFloat(radiusMeters) : 5000,
    );
  }

  @Patch(':id/location')
  async updateLocation(
    @Param('id') id: string,
    @Body() updateLocationDto: UpdateLocationDto,
  ) {
    return this.ridersService.updateLocation(id, updateLocationDto);
  }

  @UseGuards(JwtAuthGuard)
  @Patch(':id/status')
  async updateStatus(
    @Param('id') id: string,
    @Body('status') status: string,
  ) {
    return this.ridersService.updateStatus(id, status);
  }
}
