import { Injectable, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bull';
import { Queue } from 'bull';
import { PrismaService } from '../../database/prisma.service';
import {
  OpenAIUploadStatus,
  VectorStoreUploadStatus,
  UploadStatusHelper,
} from '../../documents/enums/upload-status.enum';

export interface DocumentNeedingRecovery {
  id: string;
  filename: string;
  originalName: string;
  mimeType: string;
  extractedText: string | null;
  openaiUploadStatus: string | null;
  openaiTextFileId: string | null;
  openaiFileId: string | null;
  vectorStoreStatus: string | null;
  vectorStoreFileId: string | null;
  caseId: string | null;
  openaiRetryCount: number;
  vectorStoreRetryCount: number;
}

/**
 * Service for managing upload recovery queue and operations
 * Handles failed document uploads with background retry mechanism
 */
@Injectable()
export class UploadRecoveryService {
  private readonly logger = new Logger(UploadRecoveryService.name);
  private readonly MAX_RETRY_ATTEMPTS = 10;

  constructor(
    @InjectQueue('upload-recovery') private recoveryQueue: Queue,
    private readonly prismaService: PrismaService,
  ) {}

  /**
   * Schedule recovery job to run every 15 minutes
   */
  async scheduleRecoveryJobs(): Promise<void> {
    try {
      // Remove existing repeatable job if any
      const repeatableJobs = await this.recoveryQueue.getRepeatableJobs();
      for (const job of repeatableJobs) {
        if (job.name === 'recover-failed-uploads') {
          await this.recoveryQueue.removeRepeatableByKey(job.key);
        }
      }

      // Add new repeatable job
      await this.recoveryQueue.add(
        'recover-failed-uploads',
        {},
        {
          repeat: {
            every: 15 * 60 * 1000, // 15 minutes
          },
          jobId: 'upload-recovery-cron',
          removeOnComplete: true,
          removeOnFail: false,
        },
      );

      this.logger.log('Upload recovery jobs scheduled (every 15 minutes)');
    } catch (error) {
      this.logger.error(
        `Failed to schedule recovery jobs: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Find documents needing recovery
   */
  async findDocumentsNeedingRecovery(): Promise<DocumentNeedingRecovery[]> {
    try {
      const documents = await this.prismaService.document.findMany({
        where: {
          OR: [
            // OpenAI upload failed and under retry limit
            {
              openaiUploadStatus: OpenAIUploadStatus.FAILED,
              openaiRetryCount: { lt: this.MAX_RETRY_ATTEMPTS },
            },
            // Vector store upload failed and under retry limit
            {
              vectorStoreStatus: VectorStoreUploadStatus.FAILED,
              vectorStoreRetryCount: { lt: this.MAX_RETRY_ATTEMPTS },
              caseId: { not: null }, // Only retry if has case
            },
            // Pending vector store with case assigned
            {
              vectorStoreStatus: VectorStoreUploadStatus.PENDING,
              caseId: { not: null },
              openaiUploadStatus: OpenAIUploadStatus.COMPLETED, // OpenAI must be done
            },
          ],
        },
        select: {
          id: true,
          filename: true,
          originalName: true,
          mimeType: true,
          extractedText: true,
          openaiUploadStatus: true,
          openaiTextFileId: true,
          openaiFileId: true,
          vectorStoreStatus: true,
          vectorStoreFileId: true,
          caseId: true,
          openaiRetryCount: true,
          vectorStoreRetryCount: true,
        },
        orderBy: {
          lastOpenaiUploadAt: 'asc', // Oldest first
        },
        take: 50, // Process 50 at a time to avoid overwhelming the system
      });

      this.logger.log(
        `Found ${documents.length} document(s) needing recovery`,
      );

      return documents as DocumentNeedingRecovery[];
    } catch (error) {
      this.logger.error(
        `Failed to find documents needing recovery: ${error.message}`,
        error.stack,
      );
      return [];
    }
  }

  /**
   * Queue individual document for recovery
   */
  async queueDocumentRecovery(documentId: string): Promise<void> {
    try {
      await this.recoveryQueue.add(
        'recover-single-document',
        { documentId },
        {
          attempts: 3,
          backoff: {
            type: 'exponential',
            delay: 5000, // Start with 5 seconds
          },
          removeOnComplete: true,
          removeOnFail: false,
        },
      );

      this.logger.debug(`Queued document for recovery: ${documentId}`);
    } catch (error) {
      this.logger.error(
        `Failed to queue document recovery for ${documentId}: ${error.message}`,
        error.stack,
      );
    }
  }

  /**
   * Get recovery queue statistics
   */
  async getRecoveryStats(): Promise<{
    waiting: number;
    active: number;
    completed: number;
    failed: number;
    delayed: number;
  }> {
    try {
      const [waiting, active, completed, failed, delayed] = await Promise.all([
        this.recoveryQueue.getWaiting(),
        this.recoveryQueue.getActive(),
        this.recoveryQueue.getCompleted(),
        this.recoveryQueue.getFailed(),
        this.recoveryQueue.getDelayed(),
      ]);

      return {
        waiting: waiting.length,
        active: active.length,
        completed: completed.length,
        failed: failed.length,
        delayed: delayed.length,
      };
    } catch (error) {
      this.logger.warn(
        `Failed to get recovery queue stats: ${error.message}`,
      );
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
   * Clean up old completed jobs
   */
  async cleanupOldJobs(): Promise<void> {
    try {
      await this.recoveryQueue.clean(24 * 60 * 60 * 1000, 'completed'); // 24 hours
      await this.recoveryQueue.clean(7 * 24 * 60 * 60 * 1000, 'failed'); // 7 days

      this.logger.debug('Cleaned up old recovery jobs');
    } catch (error) {
      this.logger.warn(`Failed to cleanup old jobs: ${error.message}`);
    }
  }
}
