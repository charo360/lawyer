// Polyfill DOMMatrix for PDF.js in Node.js environment BEFORE any other imports
import { DOMMatrix } from '@napi-rs/canvas';
if (typeof globalThis.DOMMatrix === 'undefined') {
  (globalThis as any).DOMMatrix = DOMMatrix;
}

import { NestFactory } from '@nestjs/core';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor';
import { securityConfig } from './config/security.config';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    bodyParser: true,
    rawBody: true,
  });

  // Increase payload size limits for file uploads (100MB)
  app.use(require('express').json({ limit: '100mb' }));
  app.use(require('express').urlencoded({ limit: '100mb', extended: true }));
  app.use(require('express').raw({ limit: '100mb', type: 'application/octet-stream' }));

  // Set global API prefix
  app.setGlobalPrefix('api/v1');

  // Add health check endpoint (without api prefix)
  app.use('/health', (req, res) => {
    res.status(200).json({
      status: 'OK',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      environment: process.env.NODE_ENV || 'development',
    });
  });

  // Configure helmet for security headers
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: securityConfig.csp.directives,
      },
      crossOriginEmbedderPolicy: false,
    }),
  );

  // Configure CORS
  app.enableCors(securityConfig.cors);

  // Global logging interceptor
  app.useGlobalInterceptors(new LoggingInterceptor(app.get('winston')));

  const port = process.env.PORT || 3001;
  await app.listen(port);
  console.log(`🚀 Application is running on: http://localhost:${port}`);
  console.log(`📋 API Documentation: http://localhost:${port}/api/v1`);
  console.log(`❤️  Health Check: http://localhost:${port}/health`);
}

void bootstrap();
