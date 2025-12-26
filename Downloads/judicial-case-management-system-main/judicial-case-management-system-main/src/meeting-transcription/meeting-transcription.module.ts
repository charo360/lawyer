import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bull';
import { ConfigModule } from '@nestjs/config';
import { DatabaseModule } from '../database/database.module';
import { DocumentsModule } from '../documents/documents.module';
import { MeetingTranscriptionService } from './meeting-transcription.service';
import { MeetingTranscriptionController } from './meeting-transcription.controller';
import { RecallAiService } from './services/recall-ai.service';
import { ElevenLabsService } from './services/elevenlabs.service';
import { TranscriptProcessingService } from './services/transcript-processing.service';
import { TranscriptVectorStoreService } from './services/transcript-vector-store.service';
import { RecallWebhookController } from './webhooks/recall-webhook.controller';
import { TranscriptProcessingProcessor } from './processors/transcript-processing.processor';

@Module({
  imports: [
    ConfigModule,
    DatabaseModule,
    DocumentsModule,
    BullModule.registerQueue({
      name: 'transcript-processing',
    }),
  ],
  controllers: [MeetingTranscriptionController, RecallWebhookController],
  providers: [
    MeetingTranscriptionService,
    RecallAiService,
    ElevenLabsService,
    TranscriptProcessingService,
    TranscriptVectorStoreService,
    TranscriptProcessingProcessor,
  ],
  exports: [
    MeetingTranscriptionService,
    RecallAiService,
    ElevenLabsService,
    TranscriptProcessingService,
    TranscriptVectorStoreService,
  ],
})
export class MeetingTranscriptionModule {}
