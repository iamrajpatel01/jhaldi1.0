import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module';
import { GlobalExceptionFilter } from './common/filters/global-exception.filter';
import * as basicAuth from 'express-basic-auth';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));

  // Environment Variable Validation for Production
  if (process.env.NODE_ENV === 'production') {
    if (!process.env.R2_SECRET_ACCESS_KEY) {
      throw new Error('R2_SECRET_ACCESS_KEY is required in production');
    }
    if (!process.env.JWT_SECRET || process.env.JWT_SECRET.includes('change-in-production')) {
      throw new Error('⚠️ JWT_SECRET must be set securely in production');
    }
  }

  // HTTPS Enforcement Middleware
  app.use((req: any, res: any, next: any) => {
    if (process.env.NODE_ENV === 'production' && !req.secure && req.get('x-forwarded-proto') !== 'https') {
      return res.redirect(301, 'https://' + req.get('host') + req.url);
    }
    next();
  });

  // Strips unknown fields and coerces query-string numbers/booleans —
  // one line that quietly prevents a whole category of bad-input bugs.
  app.useGlobalPipes(new ValidationPipe({ 
    whitelist: true, 
    forbidNonWhitelisted: true, 
    transform: true 
  }));
  app.useGlobalFilters(new GlobalExceptionFilter());
  // 1. Strict CORS Policy
  const corsOrigins = process.env.NODE_ENV === 'production'
    ? ['https://rajpatel.com', 'https://admin.rajpatel.com', 'https://www.rajpatel.com']
    : ['https://rajpatel.com', 'https://admin.rajpatel.com', 'http://localhost:3000'];

  app.enableCors({
    origin: corsOrigins,
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE',
    credentials: true,
  });

  const config = new DocumentBuilder()
    .setTitle('NepalMart API')
    .setDescription('The NepalMart backend API documentation')
    .setVersion('0.1.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, config);

  // Protect Swagger UI natively before it is mounted
  if (process.env.NODE_ENV === 'production') {
    app.use(
      ['/api/docs', '/api/docs-json', '/api/docs-yaml'],
      basicAuth({
        challenge: true,
        users: {
          admin: process.env.DOCS_TOKEN || 'your-secret-key',
        },
      }),
    );
  }

  SwaggerModule.setup('api/docs', app, document);

  const port = process.env.PORT ?? 3001;
  await app.listen(port);
  
  if (process.env.NODE_ENV !== 'production') {
    console.log(`NepalMart backend running on http://localhost:${port}`);
  }
}
bootstrap();
