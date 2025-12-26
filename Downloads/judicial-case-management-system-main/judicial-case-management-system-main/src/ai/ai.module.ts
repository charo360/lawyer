import { Module, forwardRef } from '@nestjs/common';
import { CaseAnalyzerService } from './services/case-analyzer.service';
import { DocumentGenerationService } from './services/document-generation.service';
import { WorkflowDetectionService } from './services/workflow-detection.service';
import { TemplateManagementService } from './services/template-management.service';
import { LegalStandardsService } from './services/legal-standards.service';
import { IntelligentDocumentAnalyzerService } from './services/intelligent-document-analyzer.service';
import { SmartRoutingService } from './services/smart-routing.service';
import { DocumentExportService } from './document-export.service';
import { AiController } from './ai.controller';
import { DatabaseModule } from '../database/database.module';
import { QueueModule } from '../queue/queue.module';
import { CaseChatModule } from '../case-chat/case-chat.module';
import { LegalResearchModule } from '../legal-research/legal-research.module';
import { DocumentsModule } from '../documents/documents.module';

@Module({
  imports: [
    DatabaseModule,
    forwardRef(() => QueueModule),
    CaseChatModule,
    LegalResearchModule,
    forwardRef(() => DocumentsModule),
  ],
  controllers: [AiController],
  providers: [
    CaseAnalyzerService,
    DocumentGenerationService,
    WorkflowDetectionService,
    TemplateManagementService,
    LegalStandardsService,
    IntelligentDocumentAnalyzerService,
    SmartRoutingService,
    DocumentExportService,
  ],
  exports: [
    CaseAnalyzerService,
    DocumentGenerationService,
    WorkflowDetectionService,
    TemplateManagementService,
    LegalStandardsService,
    IntelligentDocumentAnalyzerService,
    SmartRoutingService,
    DocumentExportService,
  ],
})
export class AiModule {}
