import { Injectable, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bull';
import { Queue } from 'bull';
import { Cron, CronExpression } from '@nestjs/schedule';

interface CleanupJobData {
  type: 'orphaned_assistants' | 'old_threads' | 'vector_stores' | 'usage_data';
  maxAge?: number; // Days
  dryRun?: boolean;
}

@Injectable()
export class AssistantCleanupQueueService {
  private readonly logger = new Logger(AssistantCleanupQueueService.name);

  constructor(
    @InjectQueue('assistant-cleanup')
    private readonly cleanupQueue: Queue<CleanupJobData>,
  ) {}

  /**
   * Queue orphaned assistant cleanup job
   */
  async queueOrphanedAssistantCleanup(dryRun = false): Promise<void> {
    try {
      await this.cleanupQueue.add(
        'cleanup-orphaned-assistants',
        {
          type: 'orphaned_assistants',
          dryRun,
        },
        {
          priority: 1,
          attempts: 3,
          backoff: {
            type: 'exponential',
            delay: 30000, // 30 seconds
          },
          removeOnComplete: 10,
          removeOnFail: 5,
        },
      );

      this.logger.log('Queued orphaned assistant cleanup job');
    } catch (error) {
      this.logger.error(
        'Failed to queue orphaned assistant cleanup',
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Queue old thread cleanup job
   */
  async queueOldThreadCleanup(maxAgeDays = 30, dryRun = false): Promise<void> {
    try {
      await this.cleanupQueue.add(
        'cleanup-old-threads',
        {
          type: 'old_threads',
          maxAge: maxAgeDays,
          dryRun,
        },
        {
          priority: 2,
          attempts: 3,
          backoff: {
            type: 'exponential',
            delay: 30000,
          },
          removeOnComplete: 10,
          removeOnFail: 5,
        },
      );

      this.logger.log(
        `Queued old thread cleanup job (maxAge: ${maxAgeDays} days)`,
      );
    } catch (error) {
      this.logger.error('Failed to queue old thread cleanup', error.stack);
      throw error;
    }
  }

  /**
   * Queue vector store cleanup job
   */
  async queueVectorStoreCleanup(dryRun = false): Promise<void> {
    try {
      await this.cleanupQueue.add(
        'cleanup-vector-stores',
        {
          type: 'vector_stores',
          dryRun,
        },
        {
          priority: 1,
          attempts: 3,
          backoff: {
            type: 'exponential',
            delay: 30000,
          },
          removeOnComplete: 10,
          removeOnFail: 5,
        },
      );

      this.logger.log('Queued vector store cleanup job');
    } catch (error) {
      this.logger.error('Failed to queue vector store cleanup', error.stack);
      throw error;
    }
  }

  /**
   * Queue usage data cleanup job
   */
  async queueUsageDataCleanup(maxAgeDays = 90, dryRun = false): Promise<void> {
    try {
      await this.cleanupQueue.add(
        'cleanup-usage-data',
        {
          type: 'usage_data',
          maxAge: maxAgeDays,
          dryRun,
        },
        {
          priority: 3,
          attempts: 2,
          backoff: {
            type: 'exponential',
            delay: 60000,
          },
          removeOnComplete: 5,
          removeOnFail: 3,
        },
      );

      this.logger.log(
        `Queued usage data cleanup job (maxAge: ${maxAgeDays} days)`,
      );
    } catch (error) {
      this.logger.error('Failed to queue usage data cleanup', error.stack);
      throw error;
    }
  }

  /**
   * Queue comprehensive cleanup (all cleanup types)
   */
  async queueComprehensiveCleanup(options?: {
    threadMaxAge?: number;
    usageMaxAge?: number;
    dryRun?: boolean;
  }): Promise<void> {
    const {
      threadMaxAge = 30,
      usageMaxAge = 90,
      dryRun = false,
    } = options || {};

    this.logger.log('Starting comprehensive cleanup...');

    // Queue all cleanup jobs with staggered delays
    await Promise.all([
      this.queueOrphanedAssistantCleanup(dryRun),
      this.queueVectorStoreCleanup(dryRun),
      // Delay thread and usage cleanup to avoid overwhelming the system
      new Promise((resolve) => setTimeout(resolve, 5000)).then(() =>
        this.queueOldThreadCleanup(threadMaxAge, dryRun),
      ),
      new Promise((resolve) => setTimeout(resolve, 10000)).then(() =>
        this.queueUsageDataCleanup(usageMaxAge, dryRun),
      ),
    ]);

    this.logger.log('All cleanup jobs queued successfully');
  }

  /**
   * Automated daily cleanup (runs at 2 AM)
   */
  @Cron(CronExpression.EVERY_DAY_AT_2AM)
  async automatedDailyCleanup(): Promise<void> {
    this.logger.log('Starting automated daily cleanup');

    try {
      await this.queueComprehensiveCleanup({
        threadMaxAge: 30, // Clean threads older than 30 days
        usageMaxAge: 90, // Clean usage data older than 90 days
        dryRun: false,
      });

      this.logger.log('Automated daily cleanup jobs scheduled successfully');
    } catch (error) {
      this.logger.error('Automated daily cleanup failed', error.stack);
    }
  }

  /**
   * Weekly maintenance cleanup (runs every Sunday at 1 AM)
   */
  @Cron('0 1 * * 0') // Every Sunday at 1 AM
  async weeklyMaintenanceCleanup(): Promise<void> {
    this.logger.log('Starting weekly maintenance cleanup');

    try {
      // More aggressive cleanup for weekly maintenance
      await this.queueComprehensiveCleanup({
        threadMaxAge: 14, // Clean threads older than 2 weeks
        usageMaxAge: 60, // Clean usage data older than 2 months
        dryRun: false,
      });

      this.logger.log('Weekly maintenance cleanup jobs scheduled successfully');
    } catch (error) {
      this.logger.error('Weekly maintenance cleanup failed', error.stack);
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
        this.cleanupQueue.getWaiting(),
        this.cleanupQueue.getActive(),
        this.cleanupQueue.getCompleted(),
        this.cleanupQueue.getFailed(),
        this.cleanupQueue.getDelayed(),
      ]);

      return {
        waiting: waiting.length,
        active: active.length,
        completed: completed.length,
        failed: failed.length,
        delayed: delayed.length,
      };
    } catch (error) {
      this.logger.error('Failed to get queue stats', error.stack);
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
   * Manually trigger cleanup with dry run for testing
   */
  async triggerDryRunCleanup(): Promise<void> {
    this.logger.log('Triggering dry run cleanup for testing');

    await this.queueComprehensiveCleanup({
      threadMaxAge: 30,
      usageMaxAge: 90,
      dryRun: true, // Dry run - no actual cleanup
    });

    this.logger.log('Dry run cleanup jobs queued');
  }

  /**
   * Clear all jobs from the queue (for maintenance)
   */
  async clearQueue(): Promise<void> {
    this.logger.warn('Clearing all jobs from cleanup queue');

    try {
      await this.cleanupQueue.obliterate({ force: true });
      this.logger.log('Cleanup queue cleared successfully');
    } catch (error) {
      this.logger.error('Failed to clear cleanup queue', error.stack);
      throw error;
    }
  }

  /**
   * Pause the cleanup queue
   */
  async pauseQueue(): Promise<void> {
    try {
      await this.cleanupQueue.pause();
      this.logger.log('Cleanup queue paused');
    } catch (error) {
      this.logger.error('Failed to pause cleanup queue', error.stack);
      throw error;
    }
  }

  /**
   * Resume the cleanup queue
   */
  async resumeQueue(): Promise<void> {
    try {
      await this.cleanupQueue.resume();
      this.logger.log('Cleanup queue resumed');
    } catch (error) {
      this.logger.error('Failed to resume cleanup queue', error.stack);
      throw error;
    }
  }
}
