import { Injectable, NotFoundException, BadRequestException, ConflictException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateOrderDto } from './dto/create-order.dto';
import { UpdateOrderStatusDto } from './dto/update-order-status.dto';
import { OrderStatus, Prisma } from '@prisma/client';
import { RidersService } from '../riders/riders.service';

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ridersService: RidersService,
  ) {}

  async create(dto: CreateOrderDto) {
    try {
      return await this.prisma.$transaction(async (tx) => {

      const productIds = dto.items.map(item => item.productId);
      
      // SELECT ... FOR UPDATE acquires a row-level lock.
      const products = await tx.$queryRaw<any[]>`
        SELECT id, name, stock, price, in_stock as "inStock"
        FROM products
        WHERE id IN (${Prisma.join(productIds.map(id => Prisma.sql`${id}::uuid`))})
          AND shop_id = ${dto.shopId}::uuid
        FOR UPDATE
      `;

      if (products.length !== dto.items.length) {
        throw new BadRequestException(
          'One or more products are invalid or do not belong to this shop.',
        );
      }

      const shop = await tx.shop.findUnique({ where: { id: dto.shopId } });
      if (!shop) throw new NotFoundException('Shop not found.');
      if (shop.status !== 'ACTIVE') {
        throw new BadRequestException('This shop is not currently accepting orders.');
      }

      const productMap = new Map(products.map(p => [p.id, p]));
      let subtotal = 0;
      const orderItemsData: { productId: string; qty: number; priceAtOrder: number }[] = [];

      for (const item of dto.items) {
        const product = productMap.get(item.productId)!;

        if (product.stock < item.qty || !product.inStock) {
          throw new ConflictException(
            `"${product.name}" only has ${product.stock} unit(s) in stock (you requested ${item.qty}).`,
          );
        }

        subtotal += product.price * item.qty;
        orderItemsData.push({
          productId: item.productId,
          qty: item.qty,
          priceAtOrder: product.price,
        });
      }

      // Decrement stock atomically
      for (const item of dto.items) {
        const product = productMap.get(item.productId)!;

        const updated = await tx.product.updateMany({
          where: {
            id: item.productId,
            stock: { gte: item.qty }, // 🔐 Race-condition guard: atomic check + decrement
          },
          data: {
            stock: { decrement: item.qty },
          },
        });

        if (updated.count === 0) {
          throw new ConflictException(
            `"${product.name}" just sold out. Please remove it from your cart and try again.`,
          );
        }

        // Auto-flip inStock flag when stock reaches zero
        await tx.product.updateMany({
          where: { id: item.productId, stock: 0 },
          data: { inStock: false },
        });
      }

      const commissionAmount = subtotal * shop.commissionRate;
      const deliveryFee = subtotal > 600 ? 0 : 50;

      return tx.order.create({
        data: {
          customerId: dto.customerId,
          shopId: dto.shopId,
          paymentMethod: dto.paymentMethod,
          subtotal,
          deliveryFee,
          commissionAmount,
          status: OrderStatus.PLACED,
          items: { create: orderItemsData },
        },
        include: { items: true },
      });

    }, {
      timeout: 10000,
    });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
        throw new ConflictException('Transaction failed due to a concurrent write conflict. Please try again.');
      }
      throw error;
    }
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

    const updatedOrder = await this.prisma.order.update({
      where: { id },
      data,
    });

    // Auto-assign rider if transitioning to READY
    if (dto.status === OrderStatus.READY) {
      await this.assignRiderToOrder(id).catch((err) => {
        // Log error but don't fail the status update
        console.error(`Failed to assign rider for order ${id}:`, err);
      });
    }

    return updatedOrder;
  }

  async assignRiderToOrder(orderId: string) {
    return this.prisma.$transaction(async (tx) => {
      const order = await tx.order.findUnique({
        where: { id: orderId },
        include: { shop: true },
      });

      if (!order || order.status !== OrderStatus.READY || order.riderId) {
        return order;
      }

      // Use shop location as pickup point
      const nearestRiders = await this.ridersService.findNearestRiders(
        order.shop.lat,
        order.shop.lng,
        5000 // 5km radius
      );

      let lockedRiderId: string | null = null;

      // Iterate through the nearest riders to find one we can lock
      for (const rider of nearestRiders) {
        // Use SKIP LOCKED to quickly bypass riders currently being locked by other concurrent assignments
        const locked = await tx.$queryRaw<any[]>`
          SELECT id FROM riders 
          WHERE id = ${rider.id}::uuid AND status = 'AVAILABLE' 
          FOR UPDATE SKIP LOCKED
        `;
        if (locked.length > 0) {
          lockedRiderId = locked[0].id;
          break;
        }
      }

      if (!lockedRiderId) {
        console.warn(`[Assignment] No available rider could be locked for order ${orderId} near shop ${order.shop.name}`);
        // Handle rider shortage notification logic here later
        return order; // Stay READY
      }

      // Atomic assignment
      const updatedOrder = await tx.order.update({
        where: { id: orderId },
        data: { 
          riderId: lockedRiderId,
          status: OrderStatus.RIDER_ASSIGNED 
        },
      });

      await tx.rider.update({
        where: { id: lockedRiderId },
        data: { status: 'ON_DELIVERY' },
      });

      return updatedOrder;
    }, {
      timeout: 10000,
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

  async findByShop(shopId: string) {
    return this.prisma.order.findMany({
      where: { shopId },
      include: { items: { include: { product: true } }, customer: true, rider: true },
      orderBy: { createdAt: 'desc' },
    });
  }
}
