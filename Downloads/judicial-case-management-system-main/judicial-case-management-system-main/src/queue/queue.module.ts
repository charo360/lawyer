import { Module, forwardRef } from '@nestjs/common';
import { BullModule } from '@nestjs/bull';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { DatabaseModule } from '../database/database.module';
import { DocumentProcessingService } from './services/document-processing.service';
import { DocumentProcessor } from './processors/document.processor';
import { FileStorageService } from '../documents/services/file-storage.service';
import { TextExtractionService } from '../documents/services/text-extraction.service';
import { DocumentTypeDetectionService } from '../documents/services/document-type-detection.service';
import { OpenAIOCRService } from '../documents/services/openai-ocr.service';
import { ClaudeOCRService } from '../documents/services/claude-ocr.service';
import { OpenAIFileService } from '../documents/services/openai-file.service';
import { LegalResearchQueueService } from './services/legal-research-queue.service';
import { KenyaLawResearchQueueService } from './services/kenya-law-research-queue.service';
import { LegalResearchProcessor } from './processors/legal-research.processor';
import { KenyaLawResearchProcessor } from './processors/kenya-law-research.processor';
import { DocumentGenerationQueueService } from './services/document-generation-queue.service';
import { DocumentGenerationProcessor } from './processors/document-generation.processor';
import { UploadRecoveryService } from './services/upload-recovery.service';
import { UploadRecoveryProcessor } from './processors/upload-recovery.processor';
import { UploadRetryService } from '../documents/services/upload-retry.service';
import { CasePostCreationQueueService } from './services/case-post-creation-queue.service';
import { CasePostCreationProcessor } from './processors/case-post-creation.processor';
import { QueueInitService } from './queue-init.service';
import { LegalResearchModule } from '../legal-research/legal-research.module';
import { AiModule } from '../ai/ai.module';
import { CaseChatModule } from '../case-chat/case-chat.module';
import { DocumentsModule } from '../documents/documents.module';

@Module({
  imports: [
    // Configure Bull Queue with Redis connection
    BullModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: async (configService: ConfigService) => ({
        redis: {
          host: configService.get('REDIS_HOST', 'localhost'),
          port: configService.get('REDIS_PORT', 6379),
          password: configService.get('REDIS_PASSWORD'),
          db: configService.get('REDIS_DB', 0),
          retryDelayOnFailover: 100,
          maxRetriesPerRequest: 3,
          lazyConnect: true,
        },
        defaultJobOptions: {
          removeOnComplete: 50, // Keep last 50 completed jobs
          removeOnFail: 50, // Keep last 50 failed jobs
          attempts: 3,
          backoff: {
            type: 'exponential',
            delay: 2000,
          },
        },
      }),
      inject: [ConfigService],
    }),
    // Register document processing queue
    BullModule.registerQueue({
      name: 'document-processing',
    }),
    // Register legal research queue
    BullModule.registerQueue({
      name: 'legal-research',
    }),
    // Register Kenya Law research queue
    BullModule.registerQueue({
      name: 'kenya-law-research',
    }),
    // Register document generation queue
    BullModule.registerQueue({
      name: 'document-generation',
    }),
    // Register upload recovery queue
    BullModule.registerQueue({
      name: 'upload-recovery',
    }),
    // Register case post-creation processing queue
    BullModule.registerQueue({
      name: 'case-post-creation',
    }),
    DatabaseModule,
    LegalResearchModule,
    forwardRef(() => AiModule),
    forwardRef(() => DocumentsModule), // For DocumentProcessingGateway
    CaseChatModule,
  ],
  providers: [
    DocumentProcessingService,
    DocumentProcessor,
    FileStorageService,
    TextExtractionService,
    DocumentTypeDetectionService,
    OpenAIOCRService,
    ClaudeOCRService,
    OpenAIFileService,
    LegalResearchQueueService,
    KenyaLawResearchQueueService,
    LegalResearchProcessor,
    KenyaLawResearchProcessor,
    DocumentGenerationQueueService,
    DocumentGenerationProcessor,
    UploadRecoveryService,
    UploadRecoveryProcessor,
    UploadRetryService,
    CasePostCreationQueueService,
    CasePostCreationProcessor,
    QueueInitService,
  ],
  exports: [
    DocumentProcessingService,
    LegalResearchQueueService,
    KenyaLawResearchQueueService,
    DocumentGenerationQueueService,
    UploadRecoveryService,
    UploadRetryService,
    CasePostCreationQueueService,
    BullModule,
  ],
})
export class QueueModule {}
