import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { PrismaModule } from './prisma/prisma.module';
import { ShopsModule } from './shops/shops.module';
import { ProductsModule } from './shops/products/products.module';
import { OrdersModule } from './orders/orders.module';
import { UsersModule } from './users/users.module';
import { HealthController } from './health/health.controller';
import { RidersModule } from './riders/riders.module';
import { AuthModule } from './auth/auth.module';
import { StorageModule } from './storage/storage.module';

@Module({
  imports: [
    ThrottlerModule.forRoot([
      {
        // 'reads'  — browsing products, shops, nearby search
        // High ceiling so normal customers are never blocked
        name: 'reads',
        ttl: 60000,   // 60 seconds
        limit: 100,
      },
      {
        // 'writes' — placing orders, updating status, location pings
        // Medium ceiling — protects against order-spam bots
        name: 'writes',
        ttl: 60000,
        limit: 20,
      },
      {
        // 'auth' — login, registration
        // Strict — 3 attempts per minute hard-stops brute-force attacks
        name: 'auth',
        ttl: 60000,
        limit: 3,
      },
    ]),
    PrismaModule, ShopsModule, ProductsModule, OrdersModule, UsersModule, RidersModule, AuthModule, StorageModule
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
  controllers: [HealthController],
})
export class AppModule { }