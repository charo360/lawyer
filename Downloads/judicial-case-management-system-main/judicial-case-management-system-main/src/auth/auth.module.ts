import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { HttpModule } from '@nestjs/axios';
import { BullModule } from '@nestjs/bull';

import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { JwtStrategy } from './strategies/jwt.strategy';
import { LocalStrategy } from './strategies/local.strategy';
import { TokenBlacklistService } from './services/token-blacklist.service';
import { PasswordResetService } from './services/password-reset.service';
import { OtpService } from './services/otp.service';
import { DatabaseModule } from '../database/database.module';
import { EmailService } from '../common/services/email.service';
import { EmailQueueService } from '../common/services/email-queue.service';
import { EmailProcessor } from '../common/processors/email.processor';
import { AuditLogService } from '../common/filters/audit-log.service';

@Module({
  imports: [
    DatabaseModule,
    PassportModule,
    HttpModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      useFactory: async (configService: ConfigService) => ({
        secret: configService.get<string>('JWT_SECRET'),
        signOptions: {
          expiresIn: '120m', // Default expiration for access tokens
        },
      }),
      inject: [ConfigService],
    }),
    BullModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: async (configService: ConfigService) => ({
        redis: {
          host: configService.get('REDIS_HOST') || 'localhost',
          port: configService.get('REDIS_PORT') || 6379,
          password: configService.get('REDIS_PASSWORD') || undefined,
        },
      }),
      inject: [ConfigService],
    }),
    BullModule.registerQueue({
      name: 'email',
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    JwtStrategy,
    LocalStrategy,
    TokenBlacklistService,
    PasswordResetService,
    OtpService,
    EmailService,
    EmailQueueService,
    EmailProcessor,
    AuditLogService,
  ],
  exports: [AuthService, JwtStrategy],
})
export class AuthModule {}
