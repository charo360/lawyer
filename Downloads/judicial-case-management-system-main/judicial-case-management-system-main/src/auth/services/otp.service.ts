import { Injectable, BadRequestException, Inject, UnauthorizedException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { WINSTON_MODULE_PROVIDER } from 'nest-winston';
import { Logger } from 'winston';
import * as crypto from 'crypto';
import * as bcrypt from 'bcrypt';

export interface CreateOtpRequest {
  userId: string;
  ipAddress?: string;
  userAgent?: string;
}

export interface VerifyOtpRequest {
  userId: string;
  code: string;
  ipAddress?: string;
  userAgent?: string;
}

export interface OtpResendCheckRequest {
  userId: string;
  timeWindowMinutes?: number;
}

@Injectable()
export class OtpService {
  private readonly OTP_EXPIRES_IN = 5 * 60 * 1000; // 5 minutes
  private readonly OTP_LENGTH = 6;
  private readonly MAX_OTP_ATTEMPTS = 5;
  private readonly OTP_RESEND_LIMIT = 3;
  private readonly OTP_RESEND_WINDOW = 15 * 60 * 1000; // 15 minutes
  private readonly BCRYPT_SALT_ROUNDS = 10; // Lower than passwords (12) since OTPs are short-lived

  constructor(
    private readonly prismaService: PrismaService,
    @Inject(WINSTON_MODULE_PROVIDER) private readonly logger: Logger,
  ) {}

  /**
   * Generate a random 6-digit OTP code
   */
  private generateOtpCode(): string {
    const min = 100000; // 6-digit minimum
    const max = 999999; // 6-digit maximum
    const otp = crypto.randomInt(min, max + 1);
    return otp.toString();
  }

  /**
   * Create a new OTP code for user login
   */
  async createOtp(request: CreateOtpRequest): Promise<string> {
    try {
      // Invalidate all existing unused OTPs for this user
      await this.prismaService.otpCode.updateMany({
        where: {
          userId: request.userId,
          verified: false,
          expiresAt: {
            gt: new Date(),
          },
        },
        data: {
          verified: true, // Mark as used to invalidate
        },
      });

      // Generate new OTP code (plain text - will be sent via email)
      const otpCode = this.generateOtpCode();
      const expiresAt = new Date(Date.now() + this.OTP_EXPIRES_IN);

      // Hash the OTP code before storing in database (security enhancement)
      const hashedOtpCode = await bcrypt.hash(otpCode, this.BCRYPT_SALT_ROUNDS);

      // Create new OTP record with hashed code
      await this.prismaService.otpCode.create({
        data: {
          userId: request.userId,
          code: hashedOtpCode, // Store hashed OTP, not plain text
          expiresAt,
          ipAddress: request.ipAddress,
          userAgent: request.userAgent,
          attempts: 0,
          verified: false,
        },
      });

      this.logger.info('OTP code created and hashed', {
        userId: request.userId,
        expiresAt,
        ipAddress: request.ipAddress,
      });

      // Return plain text OTP to be sent via email
      return otpCode;
    } catch (error) {
      this.logger.error('Failed to create OTP code', {
        userId: request.userId,
        error: error.message,
      });
      throw error;
    }
  }

  /**
   * Verify OTP code for user login
   */
  async verifyOtp(request: VerifyOtpRequest): Promise<boolean> {
    try {
      // Find the most recent OTP for this user
      const otpRecord = await this.prismaService.otpCode.findFirst({
        where: {
          userId: request.userId,
          verified: false,
          expiresAt: {
            gt: new Date(),
          },
        },
        orderBy: {
          createdAt: 'desc',
        },
      });

      if (!otpRecord) {
        this.logger.warn('No valid OTP found for user', {
          userId: request.userId,
          ipAddress: request.ipAddress,
        });
        throw new BadRequestException('Invalid or expired OTP code');
      }

      // Check if OTP has expired
      if (otpRecord.expiresAt < new Date()) {
        this.logger.warn('Expired OTP code attempted', {
          otpId: otpRecord.id,
          userId: request.userId,
          expiresAt: otpRecord.expiresAt,
          ipAddress: request.ipAddress,
        });
        throw new BadRequestException('OTP code has expired');
      }

      // Check if max attempts reached
      if (otpRecord.attempts >= this.MAX_OTP_ATTEMPTS) {
        this.logger.warn('Max OTP attempts reached', {
          otpId: otpRecord.id,
          userId: request.userId,
          attempts: otpRecord.attempts,
          ipAddress: request.ipAddress,
        });

        // Invalidate the OTP
        await this.prismaService.otpCode.update({
          where: { id: otpRecord.id },
          data: { verified: true },
        });

        throw new UnauthorizedException('Maximum OTP attempts reached. Please request a new code.');
      }

      // Verify OTP code using bcrypt comparison (secure hash verification)
      const isOtpValid = await bcrypt.compare(request.code, otpRecord.code);

      if (!isOtpValid) {
        // Increment attempt count
        await this.prismaService.otpCode.update({
          where: { id: otpRecord.id },
          data: {
            attempts: otpRecord.attempts + 1,
          },
        });

        this.logger.warn('Invalid OTP code attempted', {
          otpId: otpRecord.id,
          userId: request.userId,
          attempts: otpRecord.attempts + 1,
          ipAddress: request.ipAddress,
        });

        const remainingAttempts = this.MAX_OTP_ATTEMPTS - (otpRecord.attempts + 1);
        throw new BadRequestException(
          `Invalid OTP code. ${remainingAttempts} attempt(s) remaining.`
        );
      }

      // OTP is valid - mark as verified
      await this.prismaService.otpCode.update({
        where: { id: otpRecord.id },
        data: {
          verified: true,
          attempts: otpRecord.attempts + 1,
        },
      });

      this.logger.info('OTP code verified successfully', {
        otpId: otpRecord.id,
        userId: request.userId,
        ipAddress: request.ipAddress,
      });

      return true;
    } catch (error) {
      if (error instanceof BadRequestException || error instanceof UnauthorizedException) {
        throw error;
      }

      this.logger.error('Error verifying OTP code', {
        userId: request.userId,
        error: error.message,
      });
      throw new BadRequestException('Failed to verify OTP code');
    }
  }

  /**
   * Check if user can resend OTP (rate limiting)
   */
  async canResendOtp(request: OtpResendCheckRequest): Promise<boolean> {
    try {
      const timeWindowMinutes = request.timeWindowMinutes || 15;
      const since = new Date(Date.now() - timeWindowMinutes * 60 * 1000);

      const otpCount = await this.prismaService.otpCode.count({
        where: {
          userId: request.userId,
          createdAt: {
            gte: since,
          },
        },
      });

      return otpCount < this.OTP_RESEND_LIMIT;
    } catch (error) {
      this.logger.error('Failed to check OTP resend eligibility', {
        userId: request.userId,
        error: error.message,
      });
      return false;
    }
  }

  /**
   * Get OTP resend attempts count for rate limiting
   */
  async getOtpAttemptsCount(
    userId: string,
    timeWindowMinutes: number = 15,
  ): Promise<number> {
    try {
      const since = new Date(Date.now() - timeWindowMinutes * 60 * 1000);

      const count = await this.prismaService.otpCode.count({
        where: {
          userId,
          createdAt: {
            gte: since,
          },
        },
      });

      return count;
    } catch (error) {
      this.logger.error('Failed to get OTP attempts count', {
        userId,
        error: error.message,
      });
      return 0;
    }
  }

  /**
   * Invalidate all OTPs for a user
   */
  async invalidateUserOtps(userId: string): Promise<void> {
    try {
      await this.prismaService.otpCode.updateMany({
        where: {
          userId,
          verified: false,
        },
        data: {
          verified: true,
        },
      });

      this.logger.info('All OTPs invalidated for user', {
        userId,
      });
    } catch (error) {
      this.logger.error('Failed to invalidate user OTPs', {
        userId,
        error: error.message,
      });
      throw error;
    }
  }

  /**
   * Clean up expired OTP codes (should be run periodically)
   */
  async cleanupExpiredOtps(): Promise<number> {
    try {
      const result = await this.prismaService.otpCode.deleteMany({
        where: {
          expiresAt: {
            lt: new Date(),
          },
        },
      });

      this.logger.info('Cleaned up expired OTP codes', {
        deletedCount: result.count,
      });

      return result.count;
    } catch (error) {
      this.logger.error('Failed to cleanup expired OTP codes', {
        error: error.message,
      });
      throw error;
    }
  }
}
