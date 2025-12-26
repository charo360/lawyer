import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';

export interface RetryOptions {
  maxAttempts: number;
  operationType: 'openai-upload' | 'vector-store-upload';
  documentId: string;
  exponentialBackoff: boolean;
}

export interface RetryResult<T> {
  success: boolean;
  result?: T;
  error?: Error;
  attempts: number;
  totalDuration: number;
}

/**
 * Service for executing operations with retry logic and exponential backoff
 * Provides reliable upload mechanisms for OpenAI and Vector Store operations
 */
@Injectable()
export class UploadRetryService {
  private readonly logger = new Logger(UploadRetryService.name);

  constructor(private readonly prismaService: PrismaService) {}

  /**
   * Execute an operation with retry logic and exponential backoff
   */
  async executeWithRetry<T>(
    operation: () => Promise<T>,
    options: RetryOptions,
  ): Promise<RetryResult<T>> {
    const { maxAttempts, operationType, documentId, exponentialBackoff } =
      options;
    const startTime = Date.now();
    let lastError: Error | undefined;

    this.logger.log(
      `Starting ${operationType} for document ${documentId} (max ${maxAttempts} attempts)`,
    );

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        this.logger.debug(
          `${operationType} attempt ${attempt}/${maxAttempts} for document ${documentId}`,
        );

        // Execute the operation
        const result = await operation();

        const totalDuration = Date.now() - startTime;

        this.logger.log(
          `${operationType} succeeded on attempt ${attempt}/${maxAttempts} for document ${documentId} (${totalDuration}ms)`,
        );

        return {
          success: true,
          result,
          attempts: attempt,
          totalDuration,
        };
      } catch (error) {
        lastError = error as Error;

        this.logger.warn(
          `${operationType} attempt ${attempt}/${maxAttempts} failed for document ${documentId}: ${error.message}`,
        );

        // Check if error is retryable
        const isRetryable = this.isTransientError(error as Error);

        if (!isRetryable) {
          this.logger.error(
            `${operationType} failed with non-retryable error for document ${documentId}: ${error.message}`,
            error.stack,
          );

          return {
            success: false,
            error: lastError,
            attempts: attempt,
            totalDuration: Date.now() - startTime,
          };
        }

        // If this is not the last attempt, wait before retrying
        if (attempt < maxAttempts) {
          const backoffDelay = exponentialBackoff
            ? this.calculateExponentialBackoff(attempt)
            : 1000; // Fixed 1s delay if not exponential

          this.logger.debug(
            `Waiting ${backoffDelay}ms before retry attempt ${attempt + 1}`,
          );

          await this.delay(backoffDelay);
        }
      }
    }

    // All attempts failed
    const totalDuration = Date.now() - startTime;

    this.logger.error(
      `${operationType} failed after ${maxAttempts} attempts for document ${documentId} (${totalDuration}ms)`,
      lastError?.stack,
    );

    return {
      success: false,
      error: lastError,
      attempts: maxAttempts,
      totalDuration,
    };
  }

  /**
   * Calculate exponential backoff delay
   * Returns: 1s, 2s, 4s, 8s, etc.
   */
  private calculateExponentialBackoff(attempt: number): number {
    const baseDelay = 1000; // 1 second
    return baseDelay * Math.pow(2, attempt - 1);
  }

  /**
   * Check if an error is transient (retryable)
   */
  private isTransientError(error: Error): boolean {
    const errorMessage = error.message.toLowerCase();

    // Network errors
    if (
      errorMessage.includes('network') ||
      errorMessage.includes('timeout') ||
      errorMessage.includes('econnrefused') ||
      errorMessage.includes('econnreset') ||
      errorMessage.includes('etimedout')
    ) {
      return true;
    }

    // Rate limiting
    if (
      errorMessage.includes('rate limit') ||
      errorMessage.includes('429') ||
      errorMessage.includes('too many requests')
    ) {
      return true;
    }

    // Temporary server errors
    if (
      errorMessage.includes('503') ||
      errorMessage.includes('service unavailable') ||
      errorMessage.includes('502') ||
      errorMessage.includes('bad gateway')
    ) {
      return true;
    }

    // OpenAI specific transient errors
    if (
      errorMessage.includes('overloaded') ||
      errorMessage.includes('capacity')
    ) {
      return true;
    }

    // Non-retryable errors (permanent failures)
    if (
      errorMessage.includes('400') || // Bad request
      errorMessage.includes('401') || // Unauthorized
      errorMessage.includes('403') || // Forbidden
      errorMessage.includes('404') || // Not found
      errorMessage.includes('invalid') ||
      errorMessage.includes('malformed') ||
      errorMessage.includes('unauthorized')
    ) {
      return false;
    }

    // Default: treat as transient (better to retry than give up)
    return true;
  }

  /**
   * Delay execution for specified milliseconds
   */
  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /**
   * Log retry metrics for monitoring
   */
  async logRetryMetrics(
    documentId: string,
    operationType: string,
    result: RetryResult<any>,
  ): Promise<void> {
    const metricsData = {
      documentId,
      operationType,
      success: result.success,
      attempts: result.attempts,
      totalDuration: result.totalDuration,
      error: result.error?.message || null,
      timestamp: new Date(),
    };

    this.logger.debug('Retry metrics:', metricsData);

    // Could be extended to store metrics in database or send to monitoring service
  }
}
