import { Injectable, BadRequestException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../prisma/prisma.service';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import { UserRole } from './dto/login.dto'; // Re-use the existing enum for now, or define a new one

@Injectable()
export class AuthService {
  private transporter: nodemailer.Transporter;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {
    // Initialize Nodemailer SMTP transporter
    this.transporter = nodemailer.createTransport({
      host: this.configService.get<string>('SMTP_HOST'),
      port: this.configService.get<number>('SMTP_PORT'),
      secure: false, // true for 465, false for other ports
      auth: {
        user: this.configService.get<string>('SMTP_USER'),
        pass: this.configService.get<string>('SMTP_PASS'),
      },
    });
  }

  async sendOtp(email?: string, phone?: string) {
    const target = email || phone;
    if (!target) {
      throw new BadRequestException('Either email or phone number must be provided');
    }

    const otpCode = Math.floor(100000 + Math.random() * 900000).toString();
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000); // 5 mins expiry

    // Save or update OTP record
    await this.prisma.otpVerification.upsert({
      where: { identifier: target },
      update: { code: otpCode, expiresAt },
      create: { identifier: target, code: otpCode, expiresAt },
    });

    // Send via Email if provided
    if (email) {
      try {
        await this.transporter.sendMail({
          from: this.configService.get<string>('SMTP_FROM'),
          to: email,
          subject: 'Your NepalMart Verification Code',
          html: `
            <div style="font-family: Arial, sans-serif; padding: 20px; color: #333;">
              <h2>Welcome to NepalMart!</h2>
              <p>Your 6-digit verification code is:</p>
              <h1 style="color: #007bff; letter-spacing: 4px;">${otpCode}</h1>
              <p>This code will expire in 5 minutes. Do not share this with anyone.</p>
            </div>
          `,
        });
        return { message: 'OTP sent to your email address' };
      } catch (err) {
        if (process.env.NODE_ENV !== 'production') {
          console.error('Failed to send email:', err);
        }
        throw new BadRequestException('Could not send OTP to the provided email address.');
      }
    }

    // Fallback: Log SMS or call SMS gateway for phone
    if (process.env.NODE_ENV !== 'production') {
      console.log(`[SMS FALLBACK] Code for ${phone}: ${otpCode}`);
    }
    return { message: 'OTP sent via SMS' };
  }

  async verifyOtp(identifier: string, code: string, roleClaim: string = 'CUSTOMER') {
    const record = await this.prisma.otpVerification.findUnique({
      where: { identifier },
    });

    if (!record) throw new BadRequestException('No OTP requested for this identifier');
    
    // Housekeeping: delete if expired before throwing
    if (record.expiresAt < new Date()) {
      await this.prisma.otpVerification.delete({ where: { identifier } });
      throw new UnauthorizedException('OTP has expired');
    }

    if (record.code !== code) throw new UnauthorizedException('Invalid OTP code');

    // Clean up used OTP
    await this.prisma.otpVerification.delete({ where: { identifier } });

    const isEmail = identifier.includes('@');
    let actorId: string;
    let verifiedRole: string;

    if (roleClaim === UserRole.RIDER) {
      if (isEmail) throw new BadRequestException('Riders must log in with a phone number');
      
      const rider = await this.prisma.rider.findUnique({ where: { phone: identifier } });
      if (!rider) throw new UnauthorizedException('No rider found with this phone number');
      
      actorId = rider.id;
      verifiedRole = UserRole.RIDER;
    } else {
      let user = await this.prisma.user.findUnique({
        where: isEmail ? { email: identifier } : { phone: identifier },
      });

      // If user doesn't exist and they claim to be a CUSTOMER, Auto-Register them!
      if (!user) {
        if (roleClaim !== 'CUSTOMER') {
          throw new UnauthorizedException(`Account not found. Cannot auto-register as ${roleClaim}`);
        }
        
        user = await this.prisma.user.create({
          data: isEmail ? { email: identifier, phone: `tmp${Date.now().toString().slice(-12)}` } : { phone: identifier },
        });
      }

      if (user.role !== roleClaim) {
        throw new UnauthorizedException('Your account does not have the requested role');
      }

      actorId = user.id;
      verifiedRole = user.role;
    }

    return this.generateRoleBasedJwt(actorId, identifier, verifiedRole);
  }

  private async generateRoleBasedJwt(userId: string, identifier: string, role: string) {
    let expiresIn = '7d';
    if (role === 'CUSTOMER') expiresIn = '30d';
    if (role === 'RIDER') expiresIn = '7d';
    if (role === 'ADMIN' || role === 'SHOP_OWNER') expiresIn = '4h';

    const accessToken = await this.jwtService.signAsync(
      { sub: userId, phone: identifier, role },
      { expiresIn: expiresIn as any },
    );

    return { access_token: accessToken, role };
  }

  // Decode a token without verifying (used internally for debugging)
  decodeToken(token: string) {
    return this.jwtService.decode(token);
  }
}
