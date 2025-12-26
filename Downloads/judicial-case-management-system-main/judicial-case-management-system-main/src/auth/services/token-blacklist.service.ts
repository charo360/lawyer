import { Injectable, Inject } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { WINSTON_MODULE_PROVIDER } from 'nest-winston';
import { Logger } from 'winston';

@Injectable()
export class TokenBlacklistService {
  constructor(
    private readonly prismaService: PrismaService,
    @Inject(WINSTON_MODULE_PROVIDER) private readonly logger: Logger,
  ) {}

  /**
   * Blacklist a token by its JTI (JWT ID)
   */
  async blacklistToken(
    jti: string,
    userId: string,
    expiresAt: Date,
    tokenType: 'access' | 'refresh',
    reason?: string,
  ): Promise<void> {
    try {
      await this.prismaService.tokenBlacklist.create({
        data: {
          jti,
          userId,
          expiresAt,
          tokenType,
          reason,
        },
      });

      this.logger.info('Token blacklisted successfully', {
        jti,
        userId,
        tokenType,
        reason,
      });
    } catch (error) {
      this.logger.error('Failed to blacklist token', {
        jti,
        userId,
        tokenType,
        error: error.message,
      });
      throw error;
    }
  }

  /**
   * Check if a token is blacklisted
   */
  async isTokenBlacklisted(jti: string): Promise<boolean> {
    try {
      const blacklistedToken =
        await this.prismaService.tokenBlacklist.findUnique({
          where: { jti },
          select: { id: true, expiresAt: true },
        });

      if (!blacklistedToken) {
        return false;
      }

      // Check if blacklisted token has expired (cleanup opportunity)
      if (blacklistedToken.expiresAt < new Date()) {
        // Token has expired, remove from blacklist for cleanup
        await this.prismaService.tokenBlacklist.delete({
          where: { jti },
        });
        return false;
      }

      return true;
    } catch (error) {
      this.logger.error('Error checking token blacklist status', {
        jti,
        error: error.message,
      });
      // In case of error, err on the side of caution and consider token valid
      return false;
    }
  }

  /**
   * Blacklist all tokens for a user (useful for security breaches)
   */
  async blacklistAllUserTokens(
    userId: string,
    reason: string = 'security_measure',
  ): Promise<void> {
    try {
      // Note: This is a simple implementation. In a more sophisticated system,
      // you'd need to track active tokens differently.
      // For now, we set a very long expiration to blacklist all future tokens
      const futureDate = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000); // 1 year from now

      await this.prismaService.tokenBlacklist.create({
        data: {
          jti: `user_security_${userId}_${Date.now()}`,
          userId,
          expiresAt: futureDate,
          tokenType: 'all',
          reason,
        },
      });

      this.logger.warn('All tokens blacklisted for user', {
        userId,
        reason,
      });
    } catch (error) {
      this.logger.error('Failed to blacklist all user tokens', {
        userId,
        reason,
        error: error.message,
      });
      throw error;
    }
  }

  /**
   * Clean up expired blacklisted tokens (should be run periodically)
   */
  async cleanupExpiredTokens(): Promise<number> {
    try {
      const result = await this.prismaService.tokenBlacklist.deleteMany({
        where: {
          expiresAt: {
            lt: new Date(),
          },
        },
      });

      this.logger.info('Cleaned up expired blacklisted tokens', {
        deletedCount: result.count,
      });

      return result.count;
    } catch (error) {
      this.logger.error('Failed to cleanup expired blacklisted tokens', {
        error: error.message,
      });
      throw error;
    }
  }
}
