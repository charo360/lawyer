import { Injectable, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bull';
import { Queue, Job } from 'bull';
import { PrismaService } from '../../database/prisma.service';
import {
  DocumentGenerationType,
  ProcessingStatus,
  GenerationTriggerType,
} from '@prisma/client';
import {
  QueueJobData,
  WorkflowContext,
} from '../../ai/interfaces/document-generation.interface';

@Injectable()
export class DocumentGenerationQueueService {
  private readonly logger = new Logger(DocumentGenerationQueueService.name);

  constructor(
    @InjectQueue('document-generation') private readonly documentQueue: Queue,
    private readonly prismaService: PrismaService,
  ) {}

  /**
   * Queue a document generation job
   */
  async queueDocumentGeneration(
    caseId: string,
    documentType: DocumentGenerationType,
    options: {
      templateId?: string;
      triggerId?: string;
      triggerContext?: WorkflowContext;
      priority?: string;
      scheduledFor?: Date;
      customPrompt?: string;
      createdBy: string;
    },
  ): Promise<string> {
    this.logger.log(
      `Queuing document generation for case ${caseId}, type ${documentType}`,
    );

    try {
      // Create queue entry in database
      const queueEntry =
        await this.prismaService.documentGenerationQueue.create({
          data: {
            caseId,
            documentType,
            triggerId: options.triggerId,
            templateId: options.templateId,
            priority: options.priority || 'NORMAL',
            scheduledFor: options.scheduledFor,
            triggerContext: options.triggerContext || {},
            generationPrompt: options.customPrompt,
            createdBy: options.createdBy,
          },
        });

      // Prepare job data
      const jobData: QueueJobData = {
        caseId,
        documentType,
        triggerType: options.scheduledFor ? 'SCHEDULED' : 'MANUAL',
        triggerId: options.triggerId,
        templateId: options.templateId,
        priority: options.priority || 'NORMAL',
        triggerContext: options.triggerContext,
        generationPrompt: options.customPrompt,
        scheduledFor: options.scheduledFor,
        createdBy: options.createdBy,
        customParams: {
          queueEntryId: queueEntry.id,
        },
      };

      // Configure job options based on priority
      const jobOptions = this.getJobOptions(
        options.priority || 'NORMAL',
        options.scheduledFor,
      );

      // Add job to Bull queue
      const job = await this.documentQueue.add('generate-document', jobData, {
        ...jobOptions,
        jobId: queueEntry.id, // Use database ID as job ID for tracking
      });

      this.logger.log(`Document generation job queued with ID: ${job.id}`);
      return queueEntry.id;
    } catch (error) {
      this.logger.error(`Failed to queue document generation:`, error);
      throw error;
    }
  }

  /**
   * Queue bulk document generation for multiple cases
   */
  async queueBulkDocumentGeneration(
    caseIds: string[],
    documentType: DocumentGenerationType,
    options: {
      templateId?: string;
      priority?: string;
      createdBy: string;
    },
  ): Promise<string[]> {
    this.logger.log(
      `Queuing bulk document generation for ${caseIds.length} cases`,
    );

    const queueIds: string[] = [];

    try {
      for (const caseId of caseIds) {
        const queueId = await this.queueDocumentGeneration(
          caseId,
          documentType,
          {
            ...options,
            triggerContext: { bulk: true, totalCases: caseIds.length },
          },
        );
        queueIds.push(queueId);
      }

      return queueIds;
    } catch (error) {
      this.logger.error(`Failed to queue bulk document generation:`, error);
      throw error;
    }
  }

  /**
   * Queue automatic document generation based on workflow triggers
   */
  async queueAutomaticGeneration(
    caseId: string,
    triggerId: string,
    triggerContext: WorkflowContext,
  ): Promise<string | null> {
    try {
      // Get trigger configuration
      const trigger = await this.prismaService.workflowTrigger.findUnique({
        where: { id: triggerId },
        include: { template: true },
      });

      if (!trigger || !trigger.isActive) {
        this.logger.warn(`Trigger ${triggerId} not found or inactive`);
        return null;
      }

      // Check if auto-generation is enabled
      if (!trigger.autoGenerate) {
        this.logger.debug(`Trigger ${triggerId} has auto-generation disabled`);
        return null;
      }

      // Calculate delay if specified
      const scheduledFor = trigger.delayMinutes
        ? new Date(Date.now() + trigger.delayMinutes * 60 * 1000)
        : undefined;

      return await this.queueDocumentGeneration(
        caseId,
        trigger.targetDocumentType,
        {
          templateId: trigger.templateId || undefined,
          triggerId: trigger.id,
          triggerContext,
          priority: trigger.priority,
          scheduledFor,
          createdBy: 'system',
        },
      );
    } catch (error) {
      this.logger.error(`Failed to queue automatic generation:`, error);
      return null;
    }
  }

  /**
   * Get job status by queue entry ID
   */
  async getJobStatus(queueEntryId: string): Promise<{
    status: ProcessingStatus;
    progress?: number;
    result?: any;
    error?: string;
  }> {
    try {
      const queueEntry =
        await this.prismaService.documentGenerationQueue.findUnique({
          where: { id: queueEntryId },
        });

      if (!queueEntry) {
        throw new Error(`Queue entry ${queueEntryId} not found`);
      }

      // Try to get Bull job status
      try {
        const job = await this.documentQueue.getJob(queueEntryId);
        if (job) {
          const bullStatus = await job.getState();
          const progress = job.progress();

          return {
            status: this.mapBullStatusToPrisma(bullStatus),
            progress: typeof progress === 'number' ? progress : undefined,
            result: job.returnvalue,
            error: job.failedReason,
          };
        }
      } catch (bullError) {
        this.logger.debug(`Bull job not found for queue entry ${queueEntryId}`);
      }

      // Fallback to database status
      return {
        status: queueEntry.status,
        error: queueEntry.errorMessage || undefined,
      };
    } catch (error) {
      this.logger.error(`Failed to get job status:`, error);
      throw error;
    }
  }

  /**
   * Cancel a queued job
   */
  async cancelJob(queueEntryId: string): Promise<boolean> {
    try {
      // Update database status
      await this.prismaService.documentGenerationQueue.update({
        where: { id: queueEntryId },
        data: { status: ProcessingStatus.CANCELLED },
      });

      // Try to remove from Bull queue
      try {
        const job = await this.documentQueue.getJob(queueEntryId);
        if (job) {
          await job.remove();
          this.logger.log(`Cancelled job ${queueEntryId}`);
          return true;
        }
      } catch (bullError) {
        this.logger.warn(
          `Could not remove Bull job ${queueEntryId}:`,
          bullError.message,
        );
      }

      return true;
    } catch (error) {
      this.logger.error(`Failed to cancel job ${queueEntryId}:`, error);
      return false;
    }
  }

  /**
   * Get queue statistics
   */
  async getQueueStats(): Promise<{
    waiting: number;
    active: number;
    completed: number;
    failed: number;
    delayed: number;
  }> {
    try {
      const [waiting, active, completed, failed, delayed] = await Promise.all([
        this.documentQueue.getWaiting(),
        this.documentQueue.getActive(),
        this.documentQueue.getCompleted(),
        this.documentQueue.getFailed(),
        this.documentQueue.getDelayed(),
      ]);

      return {
        waiting: waiting.length,
        active: active.length,
        completed: completed.length,
        failed: failed.length,
        delayed: delayed.length,
      };
    } catch (error) {
      this.logger.error(`Failed to get queue stats:`, error);
      return {
        waiting: 0,
        active: 0,
        completed: 0,
        failed: 0,
        delayed: 0,
      };
    }
  }

  /**
   * Clean old completed and failed jobs
   */
  async cleanOldJobs(maxAge: number = 24 * 60 * 60 * 1000): Promise<void> {
    try {
      await this.documentQueue.clean(maxAge, 'completed');
      await this.documentQueue.clean(maxAge, 'failed');
      this.logger.log(`Cleaned old jobs older than ${maxAge}ms`);
    } catch (error) {
      this.logger.error(`Failed to clean old jobs:`, error);
    }
  }

  /**
   * Get job options based on priority and scheduling
   */
  private getJobOptions(priority: string, scheduledFor?: Date) {
    const baseOptions: any = {
      attempts: 3,
      backoff: {
        type: 'exponential',
        delay: 2000,
      },
    };

    // Set priority (lower number = higher priority)
    switch (priority.toUpperCase()) {
      case 'HIGH':
        baseOptions.priority = 1;
        break;
      case 'LOW':
        baseOptions.priority = 10;
        break;
      default: // NORMAL
        baseOptions.priority = 5;
        break;
    }

    // Set delay for scheduled jobs
    if (scheduledFor) {
      const delay = scheduledFor.getTime() - Date.now();
      if (delay > 0) {
        baseOptions.delay = delay;
      }
    }

    return baseOptions;
  }

  /**
   * Map Bull job status to Prisma ProcessingStatus
   */
  private mapBullStatusToPrisma(bullStatus: string): ProcessingStatus {
    switch (bullStatus) {
      case 'waiting':
      case 'delayed':
        return ProcessingStatus.PENDING;
      case 'active':
        return ProcessingStatus.PROCESSING;
      case 'completed':
        return ProcessingStatus.COMPLETED;
      case 'failed':
        return ProcessingStatus.FAILED;
      default:
        return ProcessingStatus.PENDING;
    }
  }

  /**
   * Process workflow triggers for a case
   */
  async processWorkflowTriggers(
    caseId: string,
    triggerContext: WorkflowContext,
  ): Promise<string[]> {
    this.logger.log(`Processing workflow triggers for case ${caseId}`);

    try {
      // Get applicable triggers
      const triggers = await this.prismaService.workflowTrigger.findMany({
        where: {
          isActive: true,
          autoGenerate: true,
        },
      });

      const queuedJobs: string[] = [];

      for (const trigger of triggers) {
        try {
          // Check if trigger conditions are met
          const shouldTrigger = await this.evaluateTriggerConditions(
            trigger,
            triggerContext,
          );

          if (shouldTrigger) {
            const queueId = await this.queueAutomaticGeneration(
              caseId,
              trigger.id,
              triggerContext,
            );
            if (queueId) {
              queuedJobs.push(queueId);
            }
          }
        } catch (error) {
          this.logger.error(`Failed to process trigger ${trigger.id}:`, error);
        }
      }

      this.logger.log(
        `Queued ${queuedJobs.length} automatic generation jobs for case ${caseId}`,
      );
      return queuedJobs;
    } catch (error) {
      this.logger.error(`Failed to process workflow triggers:`, error);
      return [];
    }
  }

  /**
   * Evaluate trigger conditions (simplified version)
   */
  private async evaluateTriggerConditions(
    trigger: any,
    context: WorkflowContext,
  ): Promise<boolean> {
    // This is a simplified version - in practice, this would be more sophisticated
    // and might use the WorkflowDetectionService

    const conditions = trigger.conditions || {};

    // Check document upload triggers
    if (trigger.triggerType === 'DOCUMENT_UPLOAD' && context.documentUploaded) {
      const docTypes = trigger.documentTypes || [];
      return (
        docTypes.length === 0 ||
        docTypes.includes(context.documentUploaded.documentType)
      );
    }

    // Check status change triggers
    if (trigger.triggerType === 'STATUS_CHANGE' && context.statusChanged) {
      const statuses = trigger.caseStatuses || [];
      return (
        statuses.length === 0 ||
        statuses.includes(context.statusChanged.toStatus)
      );
    }

    // Check deadline triggers
    if (
      trigger.triggerType === 'DEADLINE_APPROACHING' &&
      context.deadlineApproaching
    ) {
      const triggerDays = trigger.deadlineDays || 7;
      return context.deadlineApproaching.daysRemaining <= triggerDays;
    }

    // Check stage completion triggers
    if (trigger.triggerType === 'STAGE_COMPLETION' && context.stageCompleted) {
      const stages = trigger.workflowStages || [];
      return (
        stages.length === 0 || stages.includes(context.stageCompleted.stage)
      );
    }

    return false;
  }
}
