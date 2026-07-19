import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateProductDto } from './dto/create-product.dto';

@Injectable()
export class ProductsService {
  constructor(private prisma: PrismaService) {}

  async create(dto: CreateProductDto) {
    // Ensure the target shop exists first
    const shop = await this.prisma.shop.findUnique({ where: { id: dto.shopId } });
    if (!shop) throw new NotFoundException('Target shop not found');

    // Explicitly mapping the properties resolves the Prisma XOR type confusion
    return this.prisma.product.create({
      data: {
        name: dto.name,
        category: dto.category,
        price: dto.price,
        photoUrl: dto.photoUrl,
        shopId: dto.shopId,
      },
    });
  }

  // Update your existing method that fetches products for a shop
  async findAllByShop(shopId: string, page: number = 1, limit: number = 20) {
    const skip = (page - 1) * limit;
    
    // We run the data fetch and the total count in parallel for speed
    const [data, total] = await this.prisma.$transaction([
      this.prisma.product.findMany({
        where: { shopId },
        skip,
        take: limit,
        orderBy: { name: 'asc' }, // Sorting by name since Product has no createdAt field
      }),
      this.prisma.product.count({ where: { shopId } }),
    ]);

    return {
      data,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findOne(id: string) {
    const product = await this.prisma.product.findUnique({ where: { id } });
    if (!product) throw new NotFoundException(`Product ${id} not found`);
    return product;
  }

  async remove(id: string) {
    await this.findOne(id); // throws if not found
    return this.prisma.product.delete({ where: { id } });
  }
}
