import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Response } from 'express';

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = 'An unexpected error occurred.';

    // Handle known NestJS HTTP exceptions (e.g., NotFoundException, UnauthorizedException)
    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const exceptionResponse = exception.getResponse();
      message =
        typeof exceptionResponse === 'string'
          ? exceptionResponse
          : (exceptionResponse as any).message ?? message;
    }
    // Translate Prisma database errors into clean API responses
    else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      switch (exception.code) {
        case 'P2002':
          // Unique constraint violation (e.g., duplicate email)
          status = HttpStatus.CONFLICT;
          message = 'A record with that value already exists.';
          break;
        case 'P2025':
          // Record not found (e.g., delete/update on non-existent ID)
          status = HttpStatus.NOT_FOUND;
          message = 'The requested resource was not found.';
          break;
        case 'P2003':
          // Foreign key constraint failed
          status = HttpStatus.BAD_REQUEST;
          message = 'Related resource does not exist.';
          break;
        default:
          status = HttpStatus.BAD_REQUEST;
          message = 'A database error occurred.';
      }
      this.logger.error(`Prisma Error [${exception.code}]: ${exception.message}`);
    } else {
      // Log unknown errors server-side only — never expose the stack to the client
      this.logger.error('Unhandled exception', exception);
    }

    response.status(status).json({
      statusCode: status,
      message,
      timestamp: new Date().toISOString(),
    });
  }
}
