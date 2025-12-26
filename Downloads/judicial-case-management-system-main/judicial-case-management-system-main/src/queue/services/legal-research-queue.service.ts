import { Injectable, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bull';
import { Queue, Job } from 'bull';
import { LegalResearchJobData } from '../processors/legal-research.processor';

@Injectable()
export class LegalResearchQueueService {
  private readonly logger = new Logger(LegalResearchQueueService.name);

  constructor(
    @InjectQueue('legal-research')
    private legalResearchQueue: Queue<LegalResearchJobData>,
  ) {}

  /**
   * Queue automatic legal research for a new case
   */
  async queueAutoResearch(
    caseId: string,
    priority: number = 5,
  ): Promise<Job<LegalResearchJobData>> {
    this.logger.log(`Queuing automatic legal research for case: ${caseId}`);

    try {
      const job = await this.legalResearchQueue.add(
        'auto-research-case',
        {
          caseId,
          priority,
        },
        {
          priority, // Higher number = higher priority
          attempts: 2,
          backoff: {
            type: 'exponential',
            delay: 5000,
          },
          removeOnComplete: 5,
          removeOnFail: 3,
          delay: 10000, // Wait 10 seconds to allow case creation to complete
        },
      );

      this.logger.log(
        `Legal research queued for case ${caseId} (Job ID: ${job.id})`,
      );

      return job;
    } catch (error) {
      this.logger.error(
        `Failed to queue legal research for case: ${caseId}`,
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
      const waiting = await this.legalResearchQueue.getWaiting();
      const active = await this.legalResearchQueue.getActive();
      const completed = await this.legalResearchQueue.getCompleted();
      const failed = await this.legalResearchQueue.getFailed();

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
   * Clear completed and failed jobs
   */
  async cleanQueue(): Promise<void> {
    try {
      await this.legalResearchQueue.clean(3600000, 'completed', 10);
      await this.legalResearchQueue.clean(3600000, 'failed', 5);
      this.logger.log('Legal research queue cleaned');
    } catch (error) {
      this.logger.error('Failed to clean legal research queue', error.stack);
    }
  }
}
