import { Controller, Post, Body, Get, UseGuards, Request } from '@nestjs/common';
import { Throttle, SkipThrottle } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { JwtAuthGuard } from './jwt-auth.guard';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  /**
   * POST /auth/login
   * Body: { "phone": "9800112233", "role": "customer" }
   * Returns: { accessToken, userId, name, role, expiresIn }
   */
  // Strict: 3 attempts per minute — stops brute-force login attacks dead
  @Throttle({ auth: { ttl: 60000, limit: 3 } })
  @Post('login')
  async login(@Body() loginDto: LoginDto) {
    return this.authService.login(loginDto);
  }

  /**
   * GET /auth/me
   * Requires: Authorization: Bearer <token>
   * Returns the decoded token payload (userId, role, phone)
   * Use this to verify your token is working.
   */
  @SkipThrottle() // JWT verification is already a strong enough gate here
  @UseGuards(JwtAuthGuard)
  @Get('me')
  getProfile(@Request() req: any) {
    return req.user;
  }
}
