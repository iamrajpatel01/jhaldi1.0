import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../prisma/prisma.service';
import { LoginDto, UserRole } from './dto/login.dto';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  async login(dto: LoginDto) {
    let actorId: string;
    let name: string;

    // Look up the actor by phone in the correct table based on their role
    if (dto.role === UserRole.CUSTOMER) {
      const user = await this.prisma.user.findUnique({ where: { phone: dto.phone } });
      if (!user) throw new UnauthorizedException('No customer found with this phone number');
      actorId = user.id;
      name = user.name;

    } else if (dto.role === UserRole.RIDER) {
      const rider = await this.prisma.rider.findUnique({ where: { phone: dto.phone } });
      if (!rider) throw new UnauthorizedException('No rider found with this phone number');
      actorId = rider.id;
      name = rider.name;

    } else if (dto.role === UserRole.SHOP_OWNER || dto.role === UserRole.ADMIN) {
      // For now, shop owners and admins also use the user table.
      // In a real system, you'd have a separate staff/admin table.
      const user = await this.prisma.user.findUnique({ where: { phone: dto.phone } });
      if (!user) throw new UnauthorizedException('No account found with this phone number');
      actorId = user.id;
      name = user.name;

    } else {
      throw new UnauthorizedException('Invalid role');
    }

    // Sign the JWT — sub is the actor's UUID, role gates their permissions
    const payload = { sub: actorId, phone: dto.phone, role: dto.role };
    const accessToken = this.jwtService.sign(payload);

    return {
      accessToken,
      userId: actorId,
      name,
      role: dto.role,
      expiresIn: process.env.JWT_EXPIRES_IN ?? '7d',
    };
  }

  // Decode a token without verifying (used internally for debugging)
  decodeToken(token: string) {
    return this.jwtService.decode(token);
  }
}
