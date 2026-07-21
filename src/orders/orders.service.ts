import { Injectable, NotFoundException, BadRequestException, ConflictException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateOrderDto } from './dto/create-order.dto';
import { UpdateOrderStatusDto } from './dto/update-order-status.dto';
import { OrderStatus, Prisma } from '@prisma/client';

@Injectable()
export class OrdersService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateOrderDto) {
    try {
      return await this.prisma.$transaction(async (tx) => {

      // ── Phase 1: Read, Validate & Lock ────────
      // SELECT ... FOR UPDATE pessimistically locks these product rows at the DB level.
      // Any other concurrent transaction trying to read/write these rows will pause
      // and wait until this transaction completes. This guarantees 100% atomicity.
      const productIds = dto.items.map(item => item.productId);
      
      // Lock + fetch in one step.
      // SELECT ... FOR UPDATE acquires a row-level lock. NO other transaction can modify 
      // or acquire a lock on these rows until this transaction commits/rolls back.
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

      // Build a Map for O(1) lookups during validation and decrement loops
      const productMap = new Map(products.map(p => [p.id, p]));

      // Validate availability for every item in the cart BEFORE writing anything.
      // If item #5 is out of stock, we throw here — items 1-4 have not been
      // touched yet, so the database is already clean (no rollback needed).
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

      // ── Phase 2: Atomic stock decrements ────────────────────────────────────
      // All items have passed validation. Now decrement each atomically.
      // The `stock: { gte: item.qty }` WHERE clause is the race-condition guard —
      // if a concurrent request already took the last unit between Phase 1 and
      // Phase 2, updated.count === 0 and we throw before the order is created.
      // Prisma's transaction rolls back any decrements that already ran.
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
          // A concurrent checkout took the last unit between Phase 1 and Phase 2.
          // Prisma rolls back all previous decrements automatically.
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

      // ── Phase 3: Create the order record ────────────────────────────────────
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
      // Hard 10-second ceiling on the entire transaction to prevent deadlocks from hanging.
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
