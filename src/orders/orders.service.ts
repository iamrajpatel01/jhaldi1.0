import { Injectable, NotFoundException, BadRequestException, ConflictException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateOrderDto } from './dto/create-order.dto';
import { UpdateOrderStatusDto } from './dto/update-order-status.dto';
import { OrderStatus } from '@prisma/client';

@Injectable()
export class OrdersService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateOrderDto) {
    return this.prisma.$transaction(async (tx) => {
      // 1. Validate all products belong to the target shop
      const productIds = dto.items.map(item => item.productId);
      const products = await tx.product.findMany({
        where: { id: { in: productIds }, shopId: dto.shopId },
      });

      if (products.length !== dto.items.length) {
        throw new BadRequestException('One or more products are invalid or do not belong to this shop.');
      }

      const shop = await tx.shop.findUnique({ where: { id: dto.shopId } });
      if (!shop) throw new NotFoundException('Shop not found');
      if (shop.status !== 'ACTIVE') throw new BadRequestException('This shop is not currently accepting orders.');

      // 2. Atomic stock reservation — the critical race-condition fix.
      // The WHERE clause includes `stock: { gte: qty }` so the UPDATE only
      // executes if sufficient stock exists AT THE MOMENT of writing.
      // If two requests race, the database processes them sequentially — the
      // second one finds stock already decremented and returns P2025 (0 rows
      // updated), which we immediately convert to a clean 409 error.
      let subtotal = 0;
      const orderItemsData: { productId: string; qty: number; priceAtOrder: number }[] = [];

      for (const item of dto.items) {
        const product = products.find(p => p.id === item.productId)!;

        // Atomic decrement: only succeeds if stock >= requested qty right now
        const updated = await tx.product.updateMany({
          where: {
            id: item.productId,
            stock: { gte: item.qty }, // 🔐 The race-condition guard
          },
          data: {
            stock: { decrement: item.qty },
            // Automatically mark out-of-stock when stock reaches 0
            inStock: { set: true }, // will be corrected below via separate update if needed
          },
        });

        if (updated.count === 0) {
          // Either stock ran out or a concurrent request just took the last unit
          throw new ConflictException(
            `"${product.name}" does not have enough stock for your requested quantity (${item.qty}).`,
          );
        }

        // If stock just hit zero, flip the inStock flag
        await tx.product.updateMany({
          where: { id: item.productId, stock: 0 },
          data: { inStock: false },
        });

        subtotal += product.price * item.qty;
        orderItemsData.push({
          productId: item.productId,
          qty: item.qty,
          priceAtOrder: product.price,
        });
      }

      // 3. Calculate fees
      const commissionAmount = subtotal * shop.commissionRate;
      const deliveryFee = subtotal > 600 ? 0 : 50;

      // 4. Create the order — stock is already reserved above
      return tx.order.create({
        data: {
          customerId: dto.customerId,
          shopId: dto.shopId,
          paymentMethod: dto.paymentMethod,
          subtotal,
          deliveryFee,
          commissionAmount,
          status: OrderStatus.PLACED,
          items: {
            create: orderItemsData,
          },
        },
        include: {
          items: true,
        },
      });
    });
  }


  async updateStatus(id: string, dto: UpdateOrderStatusDto) {
    const order = await this.prisma.order.findUnique({ where: { id } });
    if (!order) throw new NotFoundException('Order not found');

    // Strict State Machine Validation
    const validTransitions: Record<OrderStatus, OrderStatus[]> = {
      [OrderStatus.PLACED]: [OrderStatus.CONFIRMED, OrderStatus.CANCELLED],
      [OrderStatus.CONFIRMED]: [OrderStatus.PREPARING, OrderStatus.CANCELLED],
      [OrderStatus.PREPARING]: [OrderStatus.READY],
      [OrderStatus.READY]: [OrderStatus.RIDER_ASSIGNED],
      [OrderStatus.RIDER_ASSIGNED]: [OrderStatus.PICKED_UP],
      [OrderStatus.PICKED_UP]: [OrderStatus.DELIVERED],
      [OrderStatus.DELIVERED]: [],
      [OrderStatus.CANCELLED]: [],
    };

    if (!validTransitions[order.status].includes(dto.status)) {
      throw new BadRequestException(`Invalid state transition from ${order.status} to ${dto.status}`);
    }

    const data: any = { status: dto.status };

    if (dto.status === OrderStatus.DELIVERED) {
      data.deliveredAt = new Date();
    }
    if (dto.riderId && dto.status === OrderStatus.RIDER_ASSIGNED) {
      data.riderId = dto.riderId;
    }

    return this.prisma.order.update({
      where: { id },
      data,
    });
  }

  async findOne(id: string) {
    return this.prisma.order.findUnique({
      where: { id },
      include: { items: true, shop: true, customer: true, rider: true },
    });
  }

  async findByCustomer(customerId: string) {
    return this.prisma.order.findMany({
      where: { customerId },
      include: { items: { include: { product: true } }, shop: true },
      orderBy: { createdAt: 'desc' },
    });
  }
}
