import { Injectable } from '@nestjs/common';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

@Injectable()
export class StorageService {
  private s3Client: S3Client;
  private bucketName: string;

  constructor() {
    this.bucketName = process.env.R2_BUCKET_NAME!;

    this.s3Client = new S3Client({
      region: 'auto', // Cloudflare R2 uses 'auto'
      endpoint: process.env.R2_ENDPOINT,
      credentials: {
        accessKeyId: process.env.R2_ACCESS_KEY_ID!,
        secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!,
      },
    });
  }

  // Generates a temporary secure upload link valid for 15 minutes
  async getUploadPresignedUrl(fileName: string, contentType: string) {
    const key = `products/${Date.now()}-${fileName}`;
    const command = new PutObjectCommand({
      Bucket: this.bucketName,
      Key: key,
      ContentType: contentType,
    });

    const uploadUrl = await getSignedUrl(this.s3Client, command, { expiresIn: 900 });
    
    // The permanent public view URL for the database photoUrl field
    const publicUrl = `${process.env.R2_PUBLIC_CUSTOM_DOMAIN}/${key}`;

    return { uploadUrl, publicUrl };
  }
}
