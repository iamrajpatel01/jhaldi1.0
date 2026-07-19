import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateOrderDto } from './dto/create-order.dto';
import { UpdateOrderStatusDto } from './dto/update-order-status.dto';
import { OrderStatus } from '@prisma/client';

@Injectable()
export class OrdersService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateOrderDto) {
    return this.prisma.$transaction(async (tx) => {
      // 1. Fetch products and shop within the transaction
      const productIds = dto.items.map(item => item.productId);
      const products = await tx.product.findMany({
        where: { id: { in: productIds }, shopId: dto.shopId },
      });

      if (products.length !== dto.items.length) {
        throw new BadRequestException('Invalid products or products do not match the target shop.');
      }

      const shop = await tx.shop.findUnique({ where: { id: dto.shopId } });
      if (!shop) throw new NotFoundException('Shop not found');

      // 2. Calculate Subtotal and Fees
      let subtotal = 0;
      const orderItemsData = dto.items.map(item => {
        const product = products.find(p => p.id === item.productId)!;
        subtotal += product.price * item.qty;
        return {
          productId: item.productId,
          qty: item.qty,
          priceAtOrder: product.price,
        };
      });

      const commissionAmount = subtotal * shop.commissionRate;
      const deliveryFee = subtotal > 600 ? 0 : 50;

      // 3. Create the order
      return tx.order.create({
        data: {
          customerId: dto.customerId,
          shopId: dto.shopId,
          paymentMethod: dto.paymentMethod,
          subtotal,
          deliveryFee,
          commissionAmount,
          status: OrderStatus.PLACED,  // enum kept for type safety vs string literal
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
