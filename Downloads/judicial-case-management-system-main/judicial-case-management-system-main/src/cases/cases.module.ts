import { Module, forwardRef } from '@nestjs/common';
import { CasesController } from './cases.controller';
import { HearingsController } from './hearings.controller';
import { CasesService } from './cases.service';
import { HearingsService } from './hearings.service';
import { DatabaseModule } from '../database/database.module';
import { AuditLogService } from '../common/filters/audit-log.service';
import { QueueModule } from '../queue/queue.module';
import { LegalResearchModule } from '../legal-research/legal-research.module';
import { DocumentsModule } from '../documents/documents.module';
import { AiModule } from '../ai/ai.module';
import { CaseChatModule } from '../case-chat/case-chat.module';
import { MeetingTranscriptionModule } from '../meeting-transcription/meeting-transcription.module';

@Module({
  imports: [
    DatabaseModule,
    forwardRef(() => QueueModule),
    LegalResearchModule,
    DocumentsModule,
    forwardRef(() => AiModule),
    CaseChatModule,
    MeetingTranscriptionModule,
  ],
  controllers: [CasesController, HearingsController],
  providers: [CasesService, HearingsService, AuditLogService],
  exports: [CasesService, HearingsService],
})
export class CasesModule {}
