import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service';

// @Global so every other module can inject PrismaService without
// re-importing PrismaModule everywhere — one connection pool, shared.
@Global()
@Module({
  providers: [PrismaService],
  exports: [PrismaService],
})
export class PrismaModule {}
