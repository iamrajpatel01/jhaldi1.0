import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Patch, UseGuards, Query } from '@nestjs/common';
import { ProductsService } from './products.service';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { RolesGuard } from '../../auth/roles.guard';
import { Roles } from '../../auth/roles.decorator';
import { CreateProductDto } from './dto/create-product.dto';

@Controller('shops/:shopId/products')
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SHOP_OWNER')
  @Post()
  create(@Param('shopId', ParseUUIDPipe) shopId: string, @Body() dto: CreateProductDto) {
    return this.productsService.create({ ...dto, shopId });
  }

  @Get()
  async findAll(
    @Param('shopId', ParseUUIDPipe) shopId: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    // Parse strings to numbers, defaulting to page 1 and 20 items if not provided
    const pageNumber = page ? parseInt(page, 10) : 1;
    const limitNumber = limit ? parseInt(limit, 10) : 20;
    
    return this.productsService.findAllByShop(shopId, pageNumber, limitNumber);
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.productsService.findOne(id);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SHOP_OWNER')
  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: Partial<CreateProductDto> & { inStock?: boolean }
  ) {
    return this.productsService.update(id, dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SHOP_OWNER')
  @Delete(':id')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.productsService.remove(id);
  }
}
