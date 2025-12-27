import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { APP_GUARD, APP_PIPE, APP_INTERCEPTOR, APP_FILTER } from '@nestjs/core';
import { WinstonModule } from 'nest-winston';
import * as winston from 'winston';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { DatabaseModule } from './database/database.module';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { CasesModule } from './cases/cases.module';
import { DocumentsModule } from './documents/documents.module';
import { QueueModule } from './queue/queue.module';
import { JwtAuthGuard } from './auth/guards/jwt-auth.guard';
import { RolesGuard } from './auth/guards/roles.guard';
import { AuditLogService } from './common/filters/audit-log.service';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { ResponseTransformInterceptor } from './common/interceptors/response-transform.interceptor';
import { CustomValidationPipe } from './common/pipes/validation.pipe';
import { securityConfig } from './config/security.config';
import { LegalResearchModule } from './legal-research/legal-research.module';
import { AiModule } from './ai/ai.module';
import { CaseChatModule } from './case-chat/case-chat.module';
import { MeetingTranscriptionModule } from './meeting-transcription/meeting-transcription.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env.development', '.env'],
    }),
    ThrottlerModule.forRoot([
      {
        name: 'short',
        ttl: securityConfig.rateLimit.short.ttl,
        limit: securityConfig.rateLimit.short.limit,
      },
      {
        name: 'medium',
        ttl: securityConfig.rateLimit.medium.ttl,
        limit: securityConfig.rateLimit.medium.limit,
      },
      {
        name: 'long',
        ttl: securityConfig.rateLimit.long.ttl,
        limit: securityConfig.rateLimit.long.limit,
      },
    ]),
    WinstonModule.forRoot({
      level: securityConfig.logging.level,
      format: winston.format.combine(
        winston.format.timestamp(),
        winston.format.errors({ stack: true }),
        winston.format.json(),
      ),
      transports: [
        ...(securityConfig.logging.enableConsole
          ? [
              new winston.transports.Console({
                format: winston.format.combine(
                  winston.format.colorize(),
                  winston.format.simple(),
                ),
              }),
            ]
          : []),
        ...(securityConfig.logging.enableFile
          ? [
              new winston.transports.File({
                filename: `${securityConfig.logging.logDir}/error.log`,
                level: 'error',
              }),
              new winston.transports.File({
                filename: `${securityConfig.logging.logDir}/combined.log`,
              }),
              new winston.transports.File({
                filename: `${securityConfig.logging.logDir}/audit.log`,
                level: 'info',
                format: winston.format.combine(
                  winston.format.timestamp(),
                  winston.format.json(),
                  winston.format((info) => {
                    return info.level === 'audit' ? info : false;
                  })(),
                ),
              }),
            ]
          : []),
      ],
    }),
    DatabaseModule,
    AuthModule,
    UsersModule,
    CasesModule,
    DocumentsModule,
    QueueModule,
    LegalResearchModule,
    AiModule,
    CaseChatModule,
    MeetingTranscriptionModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    AuditLogService,
    {
      provide: APP_PIPE,
      useClass: CustomValidationPipe,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: ResponseTransformInterceptor,
    },
    {
      provide: APP_FILTER,
      useClass: HttpExceptionFilter,
    },
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
  ],
})
export class AppModule {}
