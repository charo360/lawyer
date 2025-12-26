import { Injectable, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bull';
import { Queue, Job } from 'bull';

export interface CasePostCreationJobData {
  caseId: string;
  documentIds: string[];
  extractionIds: string[];
  skipAssistant?: boolean;
  skipVectorStore?: boolean;
  skipAISummary?: boolean;
  skipLegalResearch?: boolean;
}

export interface CasePostCreationJobResult {
  caseId: string;
  assistantCreated: boolean;
  assistantId?: string;
  documentsAddedToVectorStore: number;
  aiSummaryGenerated: boolean;
  legalResearchQueued: boolean;
  errors: string[];
}

@Injectable()
export class CasePostCreationQueueService {
  private readonly logger = new Logger(CasePostCreationQueueService.name);

  constructor(
    @InjectQueue('case-post-creation')
    private readonly casePostCreationQueue: Queue<CasePostCreationJobData>,
  ) {}

  /**
   * Queue post-creation processing for a newly created case
   */
  async queuePostCreationProcessing(
    caseId: string,
    documentIds: string[],
    extractionIds: string[],
    options?: {
      priority?: number;
      skipAssistant?: boolean;
      skipVectorStore?: boolean;
      skipAISummary?: boolean;
      skipLegalResearch?: boolean;
    },
  ): Promise<Job<CasePostCreationJobData>> {
    try {
      this.logger.log(
        `Queuing post-creation processing for case ${caseId} with ${documentIds.length} documents`,
      );

      const jobData: CasePostCreationJobData = {
        caseId,
        documentIds,
        extractionIds,
        skipAssistant: options?.skipAssistant || false,
        skipVectorStore: options?.skipVectorStore || false,
        skipAISummary: options?.skipAISummary || false,
        skipLegalResearch: options?.skipLegalResearch || false,
      };

      const job = await this.casePostCreationQueue.add(jobData, {
        priority: options?.priority || 5,
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 5000,
        },
        removeOnComplete: 100,
        removeOnFail: 100,
      });

      this.logger.log(
        `Queued case post-creation job ${job.id} for case ${caseId}`,
      );

      return job;
    } catch (error) {
      this.logger.error(
        `Failed to queue post-creation processing for case ${caseId}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Get job status for a case
   */
  async getJobStatusForCase(caseId: string): Promise<{
    status: string | null;
    progress: number;
    data?: CasePostCreationJobData;
    result?: CasePostCreationJobResult;
    error?: string;
  }> {
    try {
      // Get all jobs for this case
      const [waiting, active, completed, failed] = await Promise.all([
        this.casePostCreationQueue.getWaiting(),
        this.casePostCreationQueue.getActive(),
        this.casePostCreationQueue.getCompleted(),
        this.casePostCreationQueue.getFailed(),
      ]);

      // Find the job for this case
      const findJob = (jobs: Job[]) =>
        jobs.find((job) => job.data.caseId === caseId);

      let job: Job<CasePostCreationJobData> | undefined;
      let status: string | null = null;

      if ((job = findJob(waiting))) {
        status = 'waiting';
      } else if ((job = findJob(active))) {
        status = 'active';
      } else if ((job = findJob(completed))) {
        status = 'completed';
      } else if ((job = findJob(failed))) {
        status = 'failed';
      }

      if (!job) {
        return {
          status: null,
          progress: 0,
        };
      }

      return {
        status,
        progress: job.progress() as number,
        data: job.data,
        result: job.returnvalue as CasePostCreationJobResult,
        error: job.failedReason,
      };
    } catch (error) {
      this.logger.error(
        `Failed to get job status for case ${caseId}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Retry a failed job for a case
   */
  async retryFailedJob(caseId: string): Promise<boolean> {
    try {
      const failed = await this.casePostCreationQueue.getFailed();
      const job = failed.find((j) => j.data.caseId === caseId);

      if (!job) {
        this.logger.warn(`No failed job found for case ${caseId} to retry`);
        return false;
      }

      await job.retry();
      this.logger.log(`Retried failed job ${job.id} for case ${caseId}`);
      return true;
    } catch (error) {
      this.logger.error(`Failed to retry job for case ${caseId}`, error.stack);
      throw error;
    }
  }

  /**
   * Get queue health metrics
   */
  async getQueueMetrics(): Promise<{
    waiting: number;
    active: number;
    completed: number;
    failed: number;
    delayed: number;
  }> {
    const [waiting, active, completed, failed, delayed] = await Promise.all([
      this.casePostCreationQueue.getWaitingCount(),
      this.casePostCreationQueue.getActiveCount(),
      this.casePostCreationQueue.getCompletedCount(),
      this.casePostCreationQueue.getFailedCount(),
      this.casePostCreationQueue.getDelayedCount(),
    ]);

    return {
      waiting,
      active,
      completed,
      failed,
      delayed,
    };
  }
}
