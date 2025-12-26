import { Module } from '@nestjs/common';
import { CaseChatController } from './case-chat.controller';
import { CaseChatService } from './case-chat.service';
import { CaseChatGateway } from './case-chat.gateway';
import { ChatHistoryService } from './services/chat-history.service';
import { AssistantService } from './services/assistant.service';
import { VectorStoreService } from './services/vector-store.service';
import { ThreadService } from './services/thread.service';
import { UsageTrackingService } from './services/usage-tracking.service';
import { FileSearchService } from './services/file-search.service';
import { IntegrationTestService } from './services/integration-test.service';
import { AssistantInstructionTemplateService } from './services/assistant-instruction-template.service';
import { AssistantLifecycleService } from './services/assistant-lifecycle.service';
import { DatabaseModule } from '../database/database.module';
import { JwtModule } from '@nestjs/jwt';
import { AuditLogService } from 'src/common/filters/audit-log.service';

@Module({
  imports: [DatabaseModule, JwtModule],
  controllers: [CaseChatController],
  providers: [
    CaseChatService,
    CaseChatGateway,
    ChatHistoryService,
    AssistantService,
    VectorStoreService,
    ThreadService,
    UsageTrackingService,
    FileSearchService,
    IntegrationTestService,
    AssistantInstructionTemplateService,
    AssistantLifecycleService,
    AuditLogService,
  ],
  exports: [
    CaseChatService,
    AssistantService,
    VectorStoreService,
    ThreadService,
    UsageTrackingService,
    FileSearchService,
    IntegrationTestService,
    AssistantInstructionTemplateService,
    AssistantLifecycleService,
  ],
})
export class CaseChatModule {}
