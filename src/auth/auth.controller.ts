import { Controller, Post, Body, Get, UseGuards, Request, BadRequestException } from '@nestjs/common';
import { Throttle, SkipThrottle } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './jwt-auth.guard';
import { Public } from '../common/decorators/public.decorator';
import { SendOtpDto, VerifyOtpDto } from './dto/otp.dto';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  /**
   * POST /auth/send-otp
   * Body: { "phone": "+9779841234567" } or { "email": "user@gmail.com" }
   * Returns: Success message
   */
  // Strict: 3 attempts per minute per IP — stops brute-force email/SMS spam attacks
  @Throttle({ default: { ttl: 60000, limit: 3 } })
  @Public()
  @Post('send-otp')
  async sendOtp(@Body() dto: SendOtpDto) {
    if (!dto.email && !dto.phone) {
      throw new BadRequestException('Either email or phone number must be provided');
    }
    return this.authService.sendOtp(dto.email, dto.phone);
  }

  /**
   * POST /auth/verify-otp
   * Body: { "phone": "+9779841234567", "otp": "123456" }
   * Returns: { accessToken, role }
   */
  @SkipThrottle() // Limit is only heavily enforced on sending OTPs to prevent spam
  @Public()
  @Post('verify-otp')
  async verifyOtp(@Body() dto: VerifyOtpDto) {
    if (!dto.email && !dto.phone) {
      throw new BadRequestException('Either email or phone number must be provided');
    }
    const identifier = (dto.email || dto.phone)!;
    return this.authService.verifyOtp(identifier, dto.otp, dto.role);
  }

  /**
   * GET /auth/me
   * Requires: Authorization: Bearer <token>
   * Returns the decoded token payload (userId, role, phone)
   * Use this to verify your token is working.
   */
  @SkipThrottle() 
  @UseGuards(JwtAuthGuard)
  @Get('me')
  getProfile(@Request() req: any) {
    return req.user;
  }
}
