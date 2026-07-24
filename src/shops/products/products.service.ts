import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { StorageService } from '../../storage/storage.service';
import { CreateProductDto } from './dto/create-product.dto';

@Injectable()
export class ProductsService {
  constructor(
    private prisma: PrismaService,
    private readonly storageService: StorageService,
  ) {}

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
        stock: dto.stock,
        inStock: dto.inStock,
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
    const product = await this.prisma.product.findUnique({
      where: { id },
      include: { shop: true },
    });
    if (!product) {
      throw new NotFoundException(`Product ${id} not found`);
    }
    return product;
  }

  async update(id: string, data: any) {
    try {
      return await this.prisma.product.update({
        where: { id },
        data,
      });
    } catch (error) {
      throw new NotFoundException(`Product with ID ${id} not found`);
    }
  }

  async remove(id: string) {
    // 1. Find the product first to check if it has a photoUrl
    const product = await this.prisma.product.findUnique({
      where: { id },
    });

    if (!product) {
      throw new NotFoundException(`Product with ID ${id} not found`);
    }

    // 2. If it has an image stored in R2, delete it immediately
    if (product.photoUrl) {
      await this.storageService.deleteFileByUrl(product.photoUrl);
    }

    // 3. Delete the product from the Neon PostgreSQL database
    return this.prisma.product.delete({
      where: { id },
    });
  }
}
