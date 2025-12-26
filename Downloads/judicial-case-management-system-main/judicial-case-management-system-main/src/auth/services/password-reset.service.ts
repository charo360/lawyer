import { Injectable, BadRequestException, Inject } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { WINSTON_MODULE_PROVIDER } from 'nest-winston';
import { Logger } from 'winston';
import * as crypto from 'crypto';

export interface CreatePasswordResetRequest {
  userId: string;
  ipAddress?: string;
  userAgent?: string;
}

export interface ValidateResetTokenRequest {
  token: string;
  ipAddress?: string;
  userAgent?: string;
}

@Injectable()
export class PasswordResetService {
  private readonly RESET_TOKEN_EXPIRES_IN = 60 * 60 * 1000; // 1 hour

  constructor(
    private readonly prismaService: PrismaService,
    @Inject(WINSTON_MODULE_PROVIDER) private readonly logger: Logger,
  ) {}

  /**
   * Create a new password reset token
   */
  async createPasswordResetToken(
    request: CreatePasswordResetRequest,
  ): Promise<string> {
    try {
      // Invalidate any existing reset tokens for this user
      await this.prismaService.passwordReset.updateMany({
        where: {
          userId: request.userId,
          used: false,
          expiresAt: {
            gt: new Date(),
          },
        },
        data: {
          used: true,
          usedAt: new Date(),
        },
      });

      // Generate secure reset token
      const resetToken = crypto.randomBytes(32).toString('hex');
      const expiresAt = new Date(Date.now() + this.RESET_TOKEN_EXPIRES_IN);

      // Create new reset token record
      await this.prismaService.passwordReset.create({
        data: {
          token: resetToken,
          userId: request.userId,
          expiresAt,
          ipAddress: request.ipAddress,
          userAgent: request.userAgent,
        },
      });

      this.logger.info('Password reset token created', {
        userId: request.userId,
        expiresAt,
        ipAddress: request.ipAddress,
      });

      return resetToken;
    } catch (error) {
      this.logger.error('Failed to create password reset token', {
        userId: request.userId,
        error: error.message,
      });
      throw error;
    }
  }

  /**
   * Validate and consume a password reset token
   */
  async validateAndConsumeResetToken(
    request: ValidateResetTokenRequest,
  ): Promise<string> {
    try {
      const resetRecord = await this.prismaService.passwordReset.findUnique({
        where: {
          token: request.token,
        },
        include: {
          user: {
            select: {
              id: true,
              email: true,
              status: true,
            },
          },
        },
      });

      if (!resetRecord) {
        this.logger.warn('Invalid password reset token attempted', {
          token: request.token.substring(0, 8) + '...',
          ipAddress: request.ipAddress,
        });
        throw new BadRequestException('Invalid or expired reset token');
      }

      // Check if token is already used
      if (resetRecord.used) {
        this.logger.warn('Already used password reset token attempted', {
          tokenId: resetRecord.id,
          userId: resetRecord.userId,
          ipAddress: request.ipAddress,
        });
        throw new BadRequestException('Reset token has already been used');
      }

      // Check if token has expired
      if (resetRecord.expiresAt < new Date()) {
        this.logger.warn('Expired password reset token attempted', {
          tokenId: resetRecord.id,
          userId: resetRecord.userId,
          expiresAt: resetRecord.expiresAt,
          ipAddress: request.ipAddress,
        });
        throw new BadRequestException('Reset token has expired');
      }

      // Check if user account is still active
      if (resetRecord.user.status !== 'ACTIVE') {
        this.logger.warn('Password reset attempted for inactive user', {
          userId: resetRecord.userId,
          userStatus: resetRecord.user.status,
          ipAddress: request.ipAddress,
        });
        throw new BadRequestException('User account is not active');
      }

      // Mark token as used
      await this.prismaService.passwordReset.update({
        where: {
          id: resetRecord.id,
        },
        data: {
          used: true,
          usedAt: new Date(),
        },
      });

      this.logger.info('Password reset token validated and consumed', {
        tokenId: resetRecord.id,
        userId: resetRecord.userId,
        ipAddress: request.ipAddress,
      });

      return resetRecord.userId;
    } catch (error) {
      if (error instanceof BadRequestException) {
        throw error;
      }

      this.logger.error('Error validating password reset token', {
        token: request.token.substring(0, 8) + '...',
        error: error.message,
      });
      throw new BadRequestException('Failed to validate reset token');
    }
  }

  /**
   * Clean up expired reset tokens (should be run periodically)
   */
  async cleanupExpiredTokens(): Promise<number> {
    try {
      const result = await this.prismaService.passwordReset.deleteMany({
        where: {
          expiresAt: {
            lt: new Date(),
          },
        },
      });

      this.logger.info('Cleaned up expired password reset tokens', {
        deletedCount: result.count,
      });

      return result.count;
    } catch (error) {
      this.logger.error('Failed to cleanup expired password reset tokens', {
        error: error.message,
      });
      throw error;
    }
  }

  /**
   * Get password reset attempts for a user (for security monitoring)
   */
  async getResetAttemptsForUser(
    userId: string,
    timeWindowHours: number = 24,
  ): Promise<number> {
    try {
      const since = new Date(Date.now() - timeWindowHours * 60 * 60 * 1000);

      const count = await this.prismaService.passwordReset.count({
        where: {
          userId,
          createdAt: {
            gte: since,
          },
        },
      });

      return count;
    } catch (error) {
      this.logger.error('Failed to get reset attempts for user', {
        userId,
        error: error.message,
      });
      return 0;
    }
  }
}
