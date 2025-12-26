import { Injectable, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bull';
import { Queue } from 'bull';
import { KenyaLawResearchJobData } from '../processors/kenya-law-research.processor';

@Injectable()
export class KenyaLawResearchQueueService {
  private readonly logger = new Logger(KenyaLawResearchQueueService.name);

  constructor(
    @InjectQueue('kenya-law-research')
    private readonly kenyaLawResearchQueue: Queue<KenyaLawResearchJobData>,
  ) {}

  /**
   * Queue a Kenya Law research job for a case
   */
  async queueResearchJob(
    caseId: string,
    options?: {
      priority?: number;
      delay?: number;
    },
  ): Promise<void> {
    try {
      // Check if a job is already queued or processing for this case
      const existingJobs = await this.kenyaLawResearchQueue.getJobs([
        'waiting',
        'active',
        'delayed',
      ]);

      const existingJob = existingJobs.find(
        (job) => job.data.caseId === caseId,
      );

      if (existingJob) {
        this.logger.log(
          `Research job already exists for case ${caseId} (${existingJob.id})`,
        );
        return;
      }

      // Add new research job
      const job = await this.kenyaLawResearchQueue.add(
        'research-case',
        {
          caseId,
          priority: options?.priority || 3, // Default to normal priority
          retryCount: 0,
        },
        {
          priority: options?.priority || 3,
          delay: options?.delay || 0,
          attempts: 1, // Don't retry through Bull - we handle retries internally
          removeOnComplete: 10, // Keep last 10 completed jobs
          removeOnFail: 10, // Keep last 10 failed jobs
        },
      );

      this.logger.log(
        `Queued Kenya Law research job ${job.id} for case ${caseId}`,
      );
    } catch (error) {
      this.logger.error(
        `Failed to queue research job for case ${caseId}:`,
        error,
      );
      throw error;
    }
  }

  /**
   * Get the status of a research job for a case
   */
  async getJobStatus(caseId: string): Promise<{
    status: string;
    progress?: number;
    result?: any;
    error?: string;
  } | null> {
    try {
      // Check active jobs first
      const activeJobs = await this.kenyaLawResearchQueue.getJobs(['active']);
      const activeJob = activeJobs.find((job) => job.data.caseId === caseId);

      if (activeJob) {
        return {
          status: 'active',
          progress: await activeJob.progress(),
        };
      }

      // Check waiting jobs
      const waitingJobs = await this.kenyaLawResearchQueue.getJobs([
        'waiting',
        'delayed',
      ]);
      const waitingJob = waitingJobs.find((job) => job.data.caseId === caseId);

      if (waitingJob) {
        return {
          status: 'waiting',
        };
      }

      // Check recent completed jobs
      const completedJobs = await this.kenyaLawResearchQueue.getJobs(
        ['completed'],
        0,
        50,
      );
      const completedJob = completedJobs.find(
        (job) => job.data.caseId === caseId,
      );

      if (completedJob) {
        return {
          status: 'completed',
          progress: 100,
          result: completedJob.returnvalue,
        };
      }

      // Check recent failed jobs
      const failedJobs = await this.kenyaLawResearchQueue.getJobs(
        ['failed'],
        0,
        50,
      );
      const failedJob = failedJobs.find((job) => job.data.caseId === caseId);

      if (failedJob) {
        return {
          status: 'failed',
          error: failedJob.failedReason,
        };
      }

      return null; // No job found for this case
    } catch (error) {
      this.logger.error(`Failed to get job status for case ${caseId}:`, error);
      return null;
    }
  }

  /**
   * Cancel a pending research job
   */
  async cancelJob(caseId: string): Promise<boolean> {
    try {
      // Find and cancel waiting/delayed jobs
      const pendingJobs = await this.kenyaLawResearchQueue.getJobs([
        'waiting',
        'delayed',
      ]);
      const jobToCancel = pendingJobs.find((job) => job.data.caseId === caseId);

      if (jobToCancel) {
        await jobToCancel.remove();
        this.logger.log(
          `Cancelled research job ${jobToCancel.id} for case ${caseId}`,
        );
        return true;
      }

      this.logger.warn(
        `No pending research job found to cancel for case ${caseId}`,
      );
      return false;
    } catch (error) {
      this.logger.error(
        `Failed to cancel research job for case ${caseId}:`,
        error,
      );
      throw error;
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
      const waiting = await this.kenyaLawResearchQueue.getWaiting();
      const active = await this.kenyaLawResearchQueue.getActive();
      const completed = await this.kenyaLawResearchQueue.getCompleted();
      const failed = await this.kenyaLawResearchQueue.getFailed();
      const delayed = await this.kenyaLawResearchQueue.getDelayed();

      return {
        waiting: waiting.length,
        active: active.length,
        completed: completed.length,
        failed: failed.length,
        delayed: delayed.length,
      };
    } catch (error) {
      this.logger.error('Failed to get queue statistics:', error);
      throw error;
    }
  }

  /**
   * Retry a failed job
   */
  async retryFailedJob(caseId: string): Promise<boolean> {
    try {
      const failedJobs = await this.kenyaLawResearchQueue.getJobs(
        ['failed'],
        0,
        50,
      );
      const failedJob = failedJobs.find((job) => job.data.caseId === caseId);

      if (failedJob) {
        await failedJob.retry();
        this.logger.log(`Retrying failed research job for case ${caseId}`);
        return true;
      }

      this.logger.warn(
        `No failed research job found to retry for case ${caseId}`,
      );
      return false;
    } catch (error) {
      this.logger.error(
        `Failed to retry research job for case ${caseId}:`,
        error,
      );
      throw error;
    }
  }

  /**
   * Queue urgent research job (high priority)
   */
  async queueUrgentResearchJob(caseId: string): Promise<void> {
    return this.queueResearchJob(caseId, {
      priority: 1, // Highest priority
    });
  }

  /**
   * Queue delayed research job
   */
  async queueDelayedResearchJob(
    caseId: string,
    delayMs: number,
  ): Promise<void> {
    return this.queueResearchJob(caseId, {
      delay: delayMs,
    });
  }
}
