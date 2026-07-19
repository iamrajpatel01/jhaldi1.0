import { Controller, Post, Body, UseGuards, BadRequestException } from '@nestjs/common';
import { StorageService } from './storage.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { IsString, IsNotEmpty } from 'class-validator';

// Simple payload validation DTO
class PresignedUrlDto {
  @IsString()
  @IsNotEmpty()
  fileName: string;

  @IsString()
  @IsNotEmpty()
  contentType: string; // e.g., 'image/webp', 'image/jpeg'
}

@Controller('storage')
export class StorageController {
  constructor(private readonly storageService: StorageService) {}

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SHOP_OWNER')
  @Post('presigned-url')
  async getUploadSlot(@Body() dto: PresignedUrlDto) {
    // Basic structural guard to make sure they are trying to upload an image
    if (!dto.contentType.startsWith('image/')) {
      throw new BadRequestException('Only image file uploads are permitted.');
    }

    return this.storageService.getUploadPresignedUrl(dto.fileName, dto.contentType);
  }
}
