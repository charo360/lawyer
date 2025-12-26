import { Injectable, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bull';
import { Queue, Job } from 'bull';

export interface DocumentProcessingJobData {
  documentId: string;
  caseId?: string; // Optional for orphaned documents awaiting case creation
  filename: string;
  originalName: string;
  mimeType: string;
  fileUrl: string;
  uploadedById: string;
}

export interface ProcessingResult {
  documentId: string;
  extractedText?: string;
  textConfidence?: number;
  pageCount?: number;
  language?: string;
  summary?: string;
  keyPoints?: any;
  error?: string;
  // OCR metadata
  isScannedDocument?: boolean;
  extractionMethod?: 'native' | 'ocr' | 'claude-ocr' | 'hybrid';
  ocrAttempted?: boolean;
  ocrConfidence?: number;
}

@Injectable()
export class DocumentProcessingService {
  private readonly logger = new Logger(DocumentProcessingService.name);

  constructor(
    @InjectQueue('document-processing')
    private documentQueue: Queue<DocumentProcessingJobData>,
  ) {}

  /**
   * Add document to processing queue
   */
  async addDocumentToQueue(
    data: DocumentProcessingJobData,
    priority: number = 0,
  ): Promise<Job<DocumentProcessingJobData>> {
    this.logger.log(`Adding document to processing queue: ${data.documentId}`);

    try {
      const job = await this.documentQueue.add('process-document', data, {
        priority, // Higher number = higher priority
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 2000,
        },
        removeOnComplete: 10,
        removeOnFail: 5,
        delay: 2000, // Wait 2 seconds before processing (allows WebSocket rooms to be joined)
      });

      this.logger.log(
        `Document queued for processing: ${data.documentId} (Job ID: ${job.id})`,
      );

      return job;
    } catch (error) {
      this.logger.error(
        `Failed to add document to processing queue: ${data.documentId}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Add OCR-only processing job (for images and scanned PDFs)
   */
  async addOCRJob(
    data: DocumentProcessingJobData,
  ): Promise<Job<DocumentProcessingJobData>> {
    this.logger.log(`Adding OCR job to queue: ${data.documentId}`);

    try {
      const job = await this.documentQueue.add('extract-text', data, {
        priority: 1, // Lower priority than full processing
        attempts: 2,
        backoff: {
          type: 'fixed',
          delay: 5000,
        },
        removeOnComplete: 5,
        removeOnFail: 3,
      });

      return job;
    } catch (error) {
      this.logger.error(
        `Failed to add OCR job to queue: ${data.documentId}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Get queue statistics
   */
  async getQueueStats() {
    try {
      const waiting = await this.documentQueue.getWaiting();
      const active = await this.documentQueue.getActive();
      const completed = await this.documentQueue.getCompleted();
      const failed = await this.documentQueue.getFailed();

      return {
        waiting: waiting.length,
        active: active.length,
        completed: completed.length,
        failed: failed.length,
        total:
          waiting.length + active.length + completed.length + failed.length,
      };
    } catch (error) {
      this.logger.error('Failed to get queue stats', error.stack);
      return {
        waiting: 0,
        active: 0,
        completed: 0,
        failed: 0,
        total: 0,
      };
    }
  }

  /**
   * Get job status by ID
   */
  async getJobStatus(jobId: string | number) {
    try {
      const job = await this.documentQueue.getJob(jobId);
      if (!job) {
        return null;
      }

      return {
        id: job.id,
        name: job.name,
        data: job.data,
        progress: job.progress(),
        attemptsMade: job.attemptsMade,
        finishedOn: job.finishedOn,
        processedOn: job.processedOn,
        failedReason: job.failedReason,
        returnvalue: job.returnvalue,
      };
    } catch (error) {
      this.logger.error(`Failed to get job status: ${jobId}`, error.stack);
      return null;
    }
  }

  /**
   * Retry failed job
   */
  async retryJob(jobId: string | number): Promise<boolean> {
    try {
      const job = await this.documentQueue.getJob(jobId);
      if (!job) {
        this.logger.warn(`Job not found: ${jobId}`);
        return false;
      }

      await job.retry();
      this.logger.log(`Job retried: ${jobId}`);
      return true;
    } catch (error) {
      this.logger.error(`Failed to retry job: ${jobId}`, error.stack);
      return false;
    }
  }

  /**
   * Clean up completed and failed jobs
   */
  async cleanQueue(
    grace: number = 3600000, // 1 hour
    limit: number = 100,
  ): Promise<void> {
    try {
      await this.documentQueue.clean(grace, 'completed', limit);
      await this.documentQueue.clean(grace, 'failed', limit);
      this.logger.log(`Queue cleaned: removed old jobs older than ${grace}ms`);
    } catch (error) {
      this.logger.error('Failed to clean queue', error.stack);
    }
  }
}
