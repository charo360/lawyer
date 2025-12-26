import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bull';
import { Queue } from 'bull';
import { UploadRecoveryService } from './services/upload-recovery.service';

/**
 * Service to initialize queue jobs on application startup
 * Ensures background jobs are scheduled when the application starts
 */
@Injectable()
export class QueueInitService implements OnModuleInit {
  private readonly logger = new Logger(QueueInitService.name);

  constructor(
    private readonly uploadRecoveryService: UploadRecoveryService,
    @InjectQueue('document-processing')
    private readonly documentQueue: Queue,
    @InjectQueue('legal-research')
    private readonly legalResearchQueue: Queue,
    @InjectQueue('kenya-law-research')
    private readonly kenyaLawQueue: Queue,
    @InjectQueue('document-generation')
    private readonly documentGenerationQueue: Queue,
    @InjectQueue('upload-recovery')
    private readonly uploadRecoveryQueue: Queue,
  ) {}

  async onModuleInit() {
    try {
      this.logger.log('Initializing queue jobs...');

      // Clean all queues from previous sessions
      await this.cleanAllQueues();

      // Schedule upload recovery jobs (runs every 15 minutes)
      await this.uploadRecoveryService.scheduleRecoveryJobs();

      this.logger.log('Queue jobs initialized successfully');
      this.logger.log('- Upload recovery job: scheduled (every 15 minutes)');

      // Log queue statistics
      const stats = await this.uploadRecoveryService.getRecoveryStats();
      this.logger.log(
        `Recovery queue stats: waiting=${stats.waiting}, active=${stats.active}, delayed=${stats.delayed}`,
      );
    } catch (error) {
      this.logger.error(
        `Failed to initialize queue jobs: ${error.message}`,
        error.stack,
      );
      // Don't throw - let the application start even if job scheduling fails
      // Jobs can be manually triggered or will be scheduled on next restart
    }
  }

  /**
   * Clean all queues by removing active, waiting, and delayed jobs
   * This ensures a fresh start when the application restarts
   */
  private async cleanAllQueues() {
    const queues = [
      { name: 'document-processing', queue: this.documentQueue },
      { name: 'legal-research', queue: this.legalResearchQueue },
      { name: 'kenya-law-research', queue: this.kenyaLawQueue },
      { name: 'document-generation', queue: this.documentGenerationQueue },
      { name: 'upload-recovery', queue: this.uploadRecoveryQueue },
    ];

    this.logger.log('Cleaning all queues from previous sessions...');

    for (const { name, queue } of queues) {
      try {
        // Get counts before cleaning
        const [active, waiting, delayed] = await Promise.all([
          queue.getActive(),
          queue.getWaiting(),
          queue.getDelayed(),
        ]);

        const totalJobs = active.length + waiting.length + delayed.length;

        if (totalJobs > 0) {
          this.logger.warn(
            `Found ${totalJobs} jobs in ${name} queue (${active.length} active, ${waiting.length} waiting, ${delayed.length} delayed)`,
          );

          // Remove all active jobs (fail them gracefully)
          for (const job of active) {
            try {
              await job.discard();
              this.logger.debug(`Discarded active job ${job.id} in ${name}`);
            } catch (error) {
              this.logger.warn(
                `Failed to discard job ${job.id}: ${error.message}`,
              );
            }
          }

          // Empty waiting and delayed jobs
          await queue.empty();
          this.logger.log(
            `✓ Cleaned ${name} queue (${totalJobs} jobs removed)`,
          );
        } else {
          this.logger.debug(`✓ ${name} queue is already empty`);
        }

        // Clean old completed/failed jobs (older than 1 hour)
        await queue.clean(3600000, 'completed');
        await queue.clean(3600000, 'failed');
      } catch (error) {
        this.logger.error(
          `Failed to clean ${name} queue: ${error.message}`,
          error.stack,
        );
      }
    }

    this.logger.log('All queues cleaned successfully');
  }
}
