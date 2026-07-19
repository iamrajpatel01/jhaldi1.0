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
    let verifiedRole: string;

    if (dto.role === UserRole.RIDER) {
      // Riders live in their own table — look up by phone directly
      const rider = await this.prisma.rider.findUnique({ where: { phone: dto.phone } });
      if (!rider) throw new UnauthorizedException('No rider found with this phone number');
      actorId = rider.id;
      name = rider.name;
      verifiedRole = UserRole.RIDER;

    } else {
      // CUSTOMER, SHOP_OWNER, ADMIN all live in the users table.
      // The role is stored in the DB — we verify the claimed role matches.
      const user = await this.prisma.user.findUnique({ where: { phone: dto.phone } });

      if (!user) {
        throw new UnauthorizedException('No account found with this phone number');
      }

      // 🔐 This is the critical check: compare DB role vs. claimed role.
      // A CUSTOMER cannot claim to be an ADMIN — the DB role wins.
      if (user.role !== dto.role) {
        throw new UnauthorizedException('Your account does not have the requested role');
      }

      actorId = user.id;
      name = user.name;
      verifiedRole = user.role;
    }

    // Sign the JWT with the DB-verified role — sub is the actor's UUID
    const payload = { sub: actorId, phone: dto.phone, role: verifiedRole };
    const accessToken = this.jwtService.sign(payload);

    return {
      accessToken,
      userId: actorId,
      name,
      role: verifiedRole,
      expiresIn: process.env.JWT_EXPIRES_IN ?? '7d',
    };
  }

  // Decode a token without verifying (used internally for debugging)
  decodeToken(token: string) {
    return this.jwtService.decode(token);
  }
}
