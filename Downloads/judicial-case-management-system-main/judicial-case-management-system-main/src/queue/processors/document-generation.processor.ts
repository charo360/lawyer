import {
  Process,
  Processor,
  OnQueueActive,
  OnQueueCompleted,
  OnQueueFailed,
} from '@nestjs/bull';
import { Logger } from '@nestjs/common';
import { Job } from 'bull';
import { PrismaService } from '../../database/prisma.service';
import { DocumentGenerationService } from '../../ai/services/document-generation.service';
import { WorkflowDetectionService } from '../../ai/services/workflow-detection.service';
import { ProcessingStatus } from '@prisma/client';
import {
  QueueJobData,
  QueueJobResult,
  QueueJobProgress,
} from '../../ai/interfaces/document-generation.interface';

@Processor('document-generation')
export class DocumentGenerationProcessor {
  private readonly logger = new Logger(DocumentGenerationProcessor.name);

  constructor(
    private readonly prismaService: PrismaService,
    private readonly documentGenerationService: DocumentGenerationService,
    private readonly workflowDetectionService: WorkflowDetectionService,
  ) {}

  @Process('generate-document')
  async handleDocumentGeneration(
    job: Job<QueueJobData>,
  ): Promise<QueueJobResult> {
    const { data } = job;
    const startTime = Date.now();

    this.logger.log(
      `Processing document generation job ${job.id} for case ${data.caseId}`,
    );

    try {
      // Update job progress and database status
      await this.updateJobProgress(job, 10, 'Initializing document generation');

      // Validate case exists and is accessible
      const caseData = await this.prismaService.case.findUnique({
        where: { id: data.caseId },
        select: { id: true, caseNumber: true, status: true },
      });

      if (!caseData) {
        throw new Error(`Case ${data.caseId} not found`);
      }

      await this.updateJobProgress(
        job,
        20,
        'Case validated, starting generation',
      );

      // Generate the document using the DocumentGenerationService
      const generationResult =
        await this.documentGenerationService.generateDocument(
          data.caseId,
          data.documentType,
          data.templateId,
          data.triggerType,
          data.triggerContext,
          data.generationPrompt,
          data.createdBy,
        );

      await this.updateJobProgress(
        job,
        80,
        'Document generated, updating records',
      );

      // Update the queue entry with the generated document ID
      if (data.customParams?.queueEntryId) {
        await this.prismaService.documentGenerationQueue.update({
          where: { id: data.customParams.queueEntryId },
          data: {
            status: ProcessingStatus.COMPLETED,
            generatedDocumentId: generationResult.documentId,
            completedAt: new Date(),
            processingTime: Date.now() - startTime,
          },
        });
      }

      await this.updateJobProgress(job, 90, 'Checking for follow-up actions');

      // Check if this generation should trigger additional workflow actions
      await this.handleFollowUpActions(data, generationResult);

      await this.updateJobProgress(job, 100, 'Document generation completed');

      const result: QueueJobResult = {
        success: true,
        documentId: generationResult.documentId,
        generationTime: Date.now() - startTime,
        metadata: {
          confidence: generationResult.confidence,
          citationsIncluded: generationResult.citationsIncluded.length,
          precedentsUsed: generationResult.precedentsUsed.length,
          validationScore:
            generationResult.metadata.validationResults &&
            generationResult.metadata.validationResults.length > 0
              ? generationResult.metadata.validationResults.reduce(
                  (sum, v) => sum + (v.score || 0),
                  0,
                ) / generationResult.metadata.validationResults.length
              : 0,
        },
      };

      this.logger.log(
        `Document generation job ${job.id} completed successfully`,
      );
      return result;
    } catch (error) {
      this.logger.error(`Document generation job ${job.id} failed:`, error);

      // Update database with error
      if (data.customParams?.queueEntryId) {
        await this.prismaService.documentGenerationQueue.update({
          where: { id: data.customParams.queueEntryId },
          data: {
            status: ProcessingStatus.FAILED,
            errorMessage: error.message,
            completedAt: new Date(),
            processingTime: Date.now() - startTime,
          },
        });
      }

      // Return error result
      const result: QueueJobResult = {
        success: false,
        generationTime: Date.now() - startTime,
        errors: [error.message],
        metadata: {
          failureReason: error.message,
          jobData: data,
        },
      };

      throw error; // Re-throw to mark job as failed in Bull
    }
  }

  @OnQueueActive()
  onActive(job: Job<QueueJobData>) {
    this.logger.log(`Document generation job ${job.id} started processing`);

    // Update database status to processing
    if (job.data.customParams?.queueEntryId) {
      this.prismaService.documentGenerationQueue
        .update({
          where: { id: job.data.customParams.queueEntryId },
          data: {
            status: ProcessingStatus.PROCESSING,
            startedAt: new Date(),
            attempts: job.attemptsMade + 1,
          },
        })
        .catch((error) => {
          this.logger.error(`Failed to update queue entry status:`, error);
        });
    }
  }

  @OnQueueCompleted()
  onCompleted(job: Job<QueueJobData>, result: QueueJobResult) {
    this.logger.log(
      `Document generation job ${job.id} completed in ${result.generationTime}ms`,
    );

    // Log success metrics
    if (result.success && result.metadata) {
      this.logger.log(
        `Generation metrics - Confidence: ${result.metadata.confidence}, Citations: ${result.metadata.citationsIncluded}, Precedents: ${result.metadata.precedentsUsed}`,
      );
    }
  }

  @OnQueueFailed()
  onFailed(job: Job<QueueJobData>, error: Error) {
    this.logger.error(`Document generation job ${job.id} failed:`, error);

    // Update database with failure information
    if (job.data.customParams?.queueEntryId) {
      this.prismaService.documentGenerationQueue
        .update({
          where: { id: job.data.customParams.queueEntryId },
          data: {
            status: ProcessingStatus.FAILED,
            errorMessage: error.message,
            completedAt: new Date(),
            attempts: job.attemptsMade,
          },
        })
        .catch((updateError) => {
          this.logger.error(
            `Failed to update queue entry with failure:`,
            updateError,
          );
        });
    }

    // Determine if job should be retried
    const maxAttempts = job.opts.attempts || 3;
    if (job.attemptsMade < maxAttempts) {
      this.logger.log(
        `Job ${job.id} will be retried (attempt ${job.attemptsMade + 1}/${maxAttempts})`,
      );
    } else {
      this.logger.error(
        `Job ${job.id} exhausted all retry attempts and permanently failed`,
      );

      // Notify administrators of permanent failure for critical documents
      this.handlePermanentFailure(job.data, error);
    }
  }

  /**
   * Update job progress and optionally update database
   */
  private async updateJobProgress(
    job: Job<QueueJobData>,
    progress: number,
    description: string,
  ): Promise<void> {
    try {
      await job.progress(progress);
      this.logger.debug(
        `Job ${job.id} progress: ${progress}% - ${description}`,
      );
    } catch (error) {
      this.logger.warn(`Failed to update job progress:`, error);
    }
  }

  /**
   * Handle follow-up actions after successful document generation
   */
  private async handleFollowUpActions(
    jobData: QueueJobData,
    generationResult: any,
  ): Promise<void> {
    try {
      // Check if this document generation should trigger additional workflow actions
      if (jobData.triggerContext) {
        // Create new workflow context based on the generated document
        const newContext = {
          documentGenerated: {
            documentType: jobData.documentType,
            documentId: generationResult.documentId,
            generatedAt: new Date(),
            confidence: generationResult.confidence,
          },
          previousContext: jobData.triggerContext,
        };

        // Check for additional triggers
        const workflowDetection =
          await this.workflowDetectionService.detectWorkflowStage(
            jobData.caseId,
          );

        if (workflowDetection.autoTriggers.length > 0) {
          this.logger.log(
            `Found ${workflowDetection.autoTriggers.length} additional auto-triggers for case ${jobData.caseId}`,
          );

          // Note: We would queue additional jobs here, but to avoid circular dependencies,
          // we'll just log the potential triggers. In practice, this would be handled
          // by a separate workflow orchestrator service.
        }
      }

      // Update case status if the generated document should advance the workflow
      await this.updateCaseWorkflowStatus(jobData, generationResult);
    } catch (error) {
      this.logger.error(`Failed to handle follow-up actions:`, error);
      // Don't throw - follow-up failures shouldn't fail the main job
    }
  }

  /**
   * Update case workflow status based on generated document
   */
  private async updateCaseWorkflowStatus(
    jobData: QueueJobData,
    generationResult: any,
  ): Promise<void> {
    try {
      // Determine if case status should be updated based on document type
      const statusUpdates: Record<string, string> = {
        JUDGMENT_CIVIL: 'JUDGMENT_DELIVERED',
        JUDGMENT_CRIMINAL: 'JUDGMENT_DELIVERED',
        RULING_PRELIMINARY_OBJECTION: 'OBJECTION_UNDER_CONSIDERATION',
        ORDER_PROCEDURAL: 'DIRECTIONS_ISSUED',
        ORDER_FINAL: 'JUDGMENT_DELIVERED',
        DECREE: 'DECREE_EXTRACTED',
      };

      const newStatus = statusUpdates[jobData.documentType];
      if (newStatus) {
        const updateData: any = {
          status: newStatus as any,
        };

        // Clear ruling deadline for completed judgments
        if (jobData.documentType.includes('JUDGMENT')) {
          updateData.rulingDeadline = undefined;
        }

        await this.prismaService.case.update({
          where: { id: jobData.caseId },
          data: updateData,
        });

        this.logger.log(
          `Updated case ${jobData.caseId} status to ${newStatus}`,
        );
      }
    } catch (error) {
      this.logger.error(`Failed to update case workflow status:`, error);
    }
  }

  /**
   * Handle permanent job failure
   */
  private async handlePermanentFailure(
    jobData: QueueJobData,
    error: Error,
  ): Promise<void> {
    try {
      // Create an alert/notification for administrators
      const alertData = {
        type: 'DOCUMENT_GENERATION_FAILURE',
        severity: 'HIGH',
        caseId: jobData.caseId,
        documentType: jobData.documentType,
        error: error.message,
        timestamp: new Date(),
        requiresAction: true,
      };

      // In a production system, this might:
      // 1. Send email notifications to administrators
      // 2. Create tickets in an issue tracking system
      // 3. Log to monitoring systems (Sentry, DataDog, etc.)
      // 4. Update case status to indicate generation failure

      this.logger.error(`PERMANENT FAILURE ALERT:`, alertData);

      // Mark the case for manual attention
      await this.prismaService.case.update({
        where: { id: jobData.caseId },
        data: {
          // Add a flag or note indicating manual intervention needed
          // This could be a new field or use existing fields creatively
        },
      });
    } catch (alertError) {
      this.logger.error(
        `Failed to handle permanent failure alert:`,
        alertError,
      );
    }
  }

  /**
   * Process scheduled document generation (for deadline-based triggers)
   */
  @Process('scheduled-generation')
  async handleScheduledGeneration(
    job: Job<QueueJobData>,
  ): Promise<QueueJobResult> {
    this.logger.log(`Processing scheduled document generation job ${job.id}`);

    // Check if the scheduled generation is still needed
    const caseData = await this.prismaService.case.findUnique({
      where: { id: job.data.caseId },
      include: {
        generatedDocuments: {
          where: {
            documentType: job.data.documentType,
            isLatest: true,
          },
        },
      },
    });

    if (!caseData) {
      throw new Error(`Case ${job.data.caseId} not found`);
    }

    // Check if document was already generated
    if (caseData.generatedDocuments.length > 0) {
      this.logger.log(
        `Document of type ${job.data.documentType} already exists for case ${job.data.caseId}, skipping scheduled generation`,
      );

      return {
        success: true,
        generationTime: 0,
        warnings: ['Document already exists, scheduled generation skipped'],
        metadata: { skipped: true },
      };
    }

    // Proceed with normal generation
    return this.handleDocumentGeneration(job);
  }
}
