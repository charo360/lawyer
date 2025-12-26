import { Module, forwardRef } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { JwtModule } from '@nestjs/jwt';
import { DocumentsController } from './documents.controller';
import { DocumentsService } from './documents.service';
import { FileStorageService } from './services/file-storage.service';
import { FileValidationService } from './services/file-validation.service';
import { DocumentTypeDetectionService } from './services/document-type-detection.service';
import { TextExtractionService } from './services/text-extraction.service';
import { OpenAIFileService } from './services/openai-file.service';
import { ClaudeOCRService } from './services/claude-ocr.service';
import { DocumentProgressService } from './services/document-progress.service';
import { DocumentProcessingEstimator } from './services/processing-estimator.service';
import { DocumentProcessingGateway } from './document-processing.gateway';
import { DatabaseModule } from '../database/database.module';
import { QueueModule } from '../queue/queue.module';
import { AuditLogService } from '../common/filters/audit-log.service';
import { CaseChatModule } from '../case-chat/case-chat.module';
import { AiModule } from '../ai/ai.module';

@Module({
  imports: [
    DatabaseModule,
    forwardRef(() => AiModule), // For CaseAnalyzerService
    forwardRef(() => QueueModule),
    CaseChatModule, // For VectorSearchService
    HttpModule, // For any HTTP requests if needed
    JwtModule.register({
      secret: process.env.JWT_SECRET || 'default-secret-change-in-production',
      signOptions: { expiresIn: '7d' },
    }),
  ],
  controllers: [DocumentsController],
  providers: [
    DocumentsService,
    FileStorageService,
    FileValidationService,
    DocumentTypeDetectionService,
    TextExtractionService,
    OpenAIFileService,
    ClaudeOCRService,
    DocumentProgressService,
    AuditLogService,
    DocumentProcessingEstimator,
    DocumentProcessingGateway,
  ],
  exports: [
    DocumentsService,
    FileStorageService,
    FileValidationService,
    DocumentTypeDetectionService,
    TextExtractionService,
    OpenAIFileService,
    ClaudeOCRService,
    DocumentProgressService,
    DocumentProcessingGateway,
  ],
})
export class DocumentsModule {}
