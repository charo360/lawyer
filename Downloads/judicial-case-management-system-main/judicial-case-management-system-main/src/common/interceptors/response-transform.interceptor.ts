import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { Response } from 'express';
import { ApiResponse } from '../interfaces/api-response.interface';

@Injectable()
export class ResponseTransformInterceptor<T>
  implements NestInterceptor<T, ApiResponse<T>>
{
  intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Observable<ApiResponse<T>> {
    const ctx = context.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest();

    return next.handle().pipe(
      map((data: T) => {
        // If data is already in ApiResponse format, return as is
        if (
          data &&
          typeof data === 'object' &&
          'success' in data &&
          'message' in data &&
          'statusCode' in data &&
          'timestamp' in data
        ) {
          return data as unknown as ApiResponse<T>;
        }

        // Transform raw data into ApiResponse format
        const statusCode = response.statusCode;

        return {
          success: statusCode >= 200 && statusCode < 300,
          message: this.getDefaultMessage(
            statusCode,
            request.method,
            request.url,
          ),
          statusCode,
          data,
          timestamp: new Date().toISOString(),
          path: request.url,
        };
      }),
    );
  }

  private getDefaultMessage(
    statusCode: number,
    method: string,
    path?: string,
  ): string {
    if (statusCode >= 200 && statusCode < 300) {
      // Provide contextual messages based on endpoint
      if (path) {
        if (path.includes('/auth/login')) return 'Login successful';
        if (path.includes('/auth/logout')) return 'Logout successful';
        if (path.includes('/auth/refresh'))
          return 'Token refreshed successfully';
        if (path.includes('/auth/invite'))
          return 'Invitation sent successfully';
        if (path.includes('/auth/accept-invitation'))
          return 'Invitation accepted successfully';
        if (path.includes('/auth/request-password-reset'))
          return 'If an account exists, a password reset email has been sent';
        if (path.includes('/auth/reset-password'))
          return 'Password reset successfully';
        if (path.includes('/auth/profile'))
          return 'Profile retrieved successfully';
        if (path.includes('/health')) return 'Service is healthy';
      }

      // Fallback to HTTP method-based messages
      switch (method) {
        case 'POST':
          return 'Resource created successfully';
        case 'PUT':
          return 'Resource updated successfully';
        case 'DELETE':
          return 'Resource deleted successfully';
        case 'GET':
          return 'Data retrieved successfully';
        default:
          return 'Operation completed successfully';
      }
    }
    return 'Operation failed';
  }
}
