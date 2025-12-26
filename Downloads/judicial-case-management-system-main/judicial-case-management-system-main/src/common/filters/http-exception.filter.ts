import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Inject,
  BadRequestException,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { WINSTON_MODULE_PROVIDER } from 'nest-winston';
import { Logger } from 'winston';
import {
  ApiResponse,
  ValidationErrorResponse,
} from '../interfaces/api-response.interface';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  constructor(
    @Inject(WINSTON_MODULE_PROVIDER) private readonly logger: Logger,
  ) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    const exceptionResponse =
      exception instanceof HttpException
        ? exception.getResponse()
        : { message: 'Internal server error' };

    let errorResponse: ApiResponse | ValidationErrorResponse;

    // Handle validation errors specially
    if (
      status === HttpStatus.BAD_REQUEST &&
      this.isValidationError(exceptionResponse)
    ) {
      const validationErrors = this.extractValidationErrors(exceptionResponse);
      errorResponse = {
        success: false,
        message: 'Validation failed',
        statusCode: status,
        errors: validationErrors,
        timestamp: new Date().toISOString(),
        path: request.url,
      };
    } else {
      // Handle other errors with uniform format
      const message = this.extractErrorMessage(exceptionResponse, status);
      errorResponse = {
        success: false,
        message,
        statusCode: status,
        timestamp: new Date().toISOString(),
        path: request.url,
      };
    }

    // Log the error with context
    this.logger.error('HTTP Exception', {
      ...errorResponse,
      method: request.method,
      stack: exception instanceof Error ? exception.stack : undefined,
      userId: (request as Request & { user?: { id: string } }).user?.id,
      ip: request.ip,
      userAgent: request.get('User-Agent'),
    });

    // Don't expose internal error details in production
    if (
      status === HttpStatus.INTERNAL_SERVER_ERROR &&
      process.env.NODE_ENV === 'production'
    ) {
      errorResponse.message = 'Internal server error';
    }

    response.status(status).json(errorResponse);
  }

  private isValidationError(response: any): boolean {
    return (
      typeof response === 'object' &&
      response !== null &&
      (Array.isArray(response.message) ||
        (response.error === 'Bad Request' && Array.isArray(response.message)))
    );
  }

  private extractValidationErrors(response: any): Record<string, string[]> {
    const errors: Record<string, string[]> = {};

    if (Array.isArray(response.message)) {
      response.message.forEach((error: string) => {
        // Handle class-validator error format: "property should not be empty"
        const match = error.match(/^(\w+)\s+(.+)$/);
        if (match) {
          const [, property, constraint] = match;
          if (!errors[property]) {
            errors[property] = [];
          }
          errors[property].push(constraint);
        } else {
          // Fallback for unknown format
          if (!errors.general) {
            errors.general = [];
          }
          errors.general.push(error);
        }
      });
    }

    return errors;
  }

  private extractErrorMessage(response: any, status: number): string {
    if (typeof response === 'string') {
      return response;
    }

    if (typeof response === 'object' && response !== null) {
      if (response.message) {
        return Array.isArray(response.message)
          ? response.message.join(', ')
          : response.message;
      }
      if (response.error) {
        return response.error;
      }
    }

    // Default messages based on status code
    switch (status) {
      case HttpStatus.UNAUTHORIZED:
        return 'Authentication required';
      case HttpStatus.FORBIDDEN:
        return 'Access forbidden';
      case HttpStatus.NOT_FOUND:
        return 'Resource not found';
      case HttpStatus.BAD_REQUEST:
        return 'Bad request';
      case HttpStatus.INTERNAL_SERVER_ERROR:
        return 'Internal server error';
      default:
        return 'An error occurred';
    }
  }
}
