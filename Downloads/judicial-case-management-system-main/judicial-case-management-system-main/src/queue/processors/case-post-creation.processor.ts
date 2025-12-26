import {
  Processor,
  Process,
  OnQueueActive,
  OnQueueCompleted,
  OnQueueFailed,
} from '@nestjs/bull';
import { Logger } from '@nestjs/common';
import { Job } from 'bull';
import { PrismaService } from '../../database/prisma.service';
import { AssistantLifecycleService } from '../../case-chat/services/assistant-lifecycle.service';
import { DocumentsService } from '../../documents/documents.service';
import { CaseAnalyzerService } from '../../ai/services/case-analyzer.service';
import { KenyaLawResearchQueueService } from '../services/kenya-law-research-queue.service';
import {
  CasePostCreationJobData,
  CasePostCreationJobResult,
} from '../services/case-post-creation-queue.service';

@Processor('case-post-creation')
export class CasePostCreationProcessor {
  private readonly logger = new Logger(CasePostCreationProcessor.name);

  constructor(
    private readonly prismaService: PrismaService,
    private readonly assistantLifecycleService: AssistantLifecycleService,
    private readonly documentsService: DocumentsService,
    private readonly caseAnalyzerService: CaseAnalyzerService,
    private readonly kenyaLawResearchQueue: KenyaLawResearchQueueService,
  ) {}

  @OnQueueActive()
  onActive(job: Job<CasePostCreationJobData>) {
    this.logger.log(
      `Processing case post-creation job ${job.id} for case ${job.data.caseId}`,
    );
  }

  @OnQueueCompleted()
  onCompleted(
    job: Job<CasePostCreationJobData>,
    result: CasePostCreationJobResult,
  ) {
    this.logger.log(
      `Case post-creation job ${job.id} completed for case ${job.data.caseId}. ` +
        `Assistant: ${result.assistantCreated}, Docs in VS: ${result.documentsAddedToVectorStore}, ` +
        `AI Summary: ${result.aiSummaryGenerated}, Research: ${result.legalResearchQueued}`,
    );
  }

  @OnQueueFailed()
  onFailed(job: Job<CasePostCreationJobData>, error: Error) {
    this.logger.error(
      `Case post-creation job ${job.id} failed for case ${job.data.caseId}: ${error.message}`,
      error.stack,
    );
  }

  @Process()
  async processPostCreation(
    job: Job<CasePostCreationJobData>,
  ): Promise<CasePostCreationJobResult> {
    const {
      caseId,
      documentIds,
      extractionIds,
      skipAssistant,
      skipVectorStore,
      skipAISummary,
      skipLegalResearch,
    } = job.data;

    const result: CasePostCreationJobResult = {
      caseId,
      assistantCreated: false,
      documentsAddedToVectorStore: 0,
      aiSummaryGenerated: false,
      legalResearchQueued: false,
      errors: [],
    };

    try {
      // Update case status to indicate processing has started
      await this.prismaService.case.update({
        where: { id: caseId },
        data: {
          postCreationProcessingStatus: 'IN_PROGRESS',
          postCreationProcessingStartedAt: new Date(),
        },
      });

      // Step 1: Create assistant (if not skipped)
      if (!skipAssistant) {
        try {
          this.logger.log(`Creating assistant for case ${caseId}`);
          await job.progress(10);

          const assistantResult =
            await this.assistantLifecycleService.createAssistantForCase(caseId);

          if (assistantResult.success) {
            result.assistantCreated = true;
            result.assistantId = assistantResult.assistantId;
            this.logger.log(
              `Successfully created assistant ${assistantResult.assistantId} for case ${caseId}`,
            );
          } else {
            result.errors.push(
              `Failed to create assistant: ${assistantResult.error}`,
            );
            this.logger.warn(
              `Failed to create assistant for case ${caseId}: ${assistantResult.error}`,
            );
          }
        } catch (error) {
          result.errors.push(`Assistant creation error: ${error.message}`);
          this.logger.error(
            `Error creating assistant for case ${caseId}`,
            error.stack,
          );
          // Continue processing - assistant can be created later manually
        }
      }

      await job.progress(20);

      // Step 2: Add documents to vector store (if not skipped)
      if (!skipVectorStore && documentIds.length > 0) {
        this.logger.log(
          `Adding ${documentIds.length} documents to vector store for case ${caseId}`,
        );

        let documentsProcessed = 0;
        for (let i = 0; i < documentIds.length; i++) {
          const docId = documentIds[i];
          try {
            // Use assignDocumentToCaseSystem which handles vector store integration
            await this.documentsService.assignDocumentToCaseSystem(
              docId,
              caseId,
            );
            documentsProcessed++;
            result.documentsAddedToVectorStore++;

            // Update progress (20% -> 60% based on document processing)
            const progressIncrement = 40 * ((i + 1) / documentIds.length);
            await job.progress(20 + progressIncrement);

            this.logger.log(
              `Added document ${docId} to vector store (${i + 1}/${documentIds.length})`,
            );
          } catch (error) {
            result.errors.push(
              `Failed to add document ${docId} to vector store: ${error.message}`,
            );
            this.logger.error(
              `Error adding document ${docId} to vector store`,
              error.stack,
            );
            // Continue with other documents
          }
        }

        this.logger.log(
          `Added ${documentsProcessed}/${documentIds.length} documents to vector store`,
        );
      }

      await job.progress(60);

      // Step 3: Generate AI summary (if not skipped and we have completed extractions)
      if (!skipAISummary && extractionIds.length >= 2) {
        try {
          this.logger.log(
            `Generating AI summary for case ${caseId} from ${extractionIds.length} extractions`,
          );

          const aiSummary =
            await this.caseAnalyzerService.regenerateCaseSummaryFromExtractions(
              caseId,
            );

          // Update case with AI summary
          await this.prismaService.case.update({
            where: { id: caseId },
            data: {
              summary: aiSummary.summary,
              facts: aiSummary.facts,
              description: aiSummary.description,
              legalIssues: aiSummary.keyIssues || [],
            },
          });

          result.aiSummaryGenerated = true;
          this.logger.log(
            `Successfully generated AI summary for case ${caseId}`,
          );
        } catch (error) {
          result.errors.push(`AI summary generation error: ${error.message}`);
          this.logger.error(
            `Error generating AI summary for case ${caseId}`,
            error.stack,
          );
          // Continue processing - summary can be generated later
        }
      }

      await job.progress(80);

      // Step 4: Queue legal research (if not skipped)
      if (!skipLegalResearch) {
        try {
          this.logger.log(`Queueing legal research for case ${caseId}`);

          // Get case urgency
          const caseData = await this.prismaService.case.findUnique({
            where: { id: caseId },
            select: { isUrgent: true },
          });

          await this.kenyaLawResearchQueue.queueResearchJob(caseId, {
            priority: caseData?.isUrgent ? 1 : 3,
          });

          result.legalResearchQueued = true;
          this.logger.log(
            `Successfully queued legal research for case ${caseId}`,
          );
        } catch (error) {
          result.errors.push(`Legal research queuing error: ${error.message}`);
          this.logger.error(
            `Error queuing legal research for case ${caseId}`,
            error.stack,
          );
          // Non-fatal - research can be triggered manually
        }
      }

      await job.progress(100);

      // Update case status to completed
      await this.prismaService.case.update({
        where: { id: caseId },
        data: {
          postCreationProcessingStatus:
            result.errors.length > 0 ? 'COMPLETED_WITH_ERRORS' : 'COMPLETED',
          postCreationProcessingCompletedAt: new Date(),
          postCreationProcessingError:
            result.errors.length > 0 ? result.errors.join('; ') : null,
        },
      });

      this.logger.log(
        `Case post-creation processing completed for ${caseId}. ` +
          `Errors: ${result.errors.length}`,
      );

      return result;
    } catch (error) {
      // Mark case processing as failed
      await this.prismaService.case.update({
        where: { id: caseId },
        data: {
          postCreationProcessingStatus: 'FAILED',
          postCreationProcessingCompletedAt: new Date(),
          postCreationProcessingError: error.message,
        },
      });

      this.logger.error(
        `Case post-creation processing failed for ${caseId}`,
        error.stack,
      );

      throw error;
    }
  }
}
