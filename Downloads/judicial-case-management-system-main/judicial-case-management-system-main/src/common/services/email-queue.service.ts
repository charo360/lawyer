import { InjectQueue } from '@nestjs/bull';
import { Injectable, Inject } from '@nestjs/common';
import { Queue } from 'bull';
import { WINSTON_MODULE_PROVIDER } from 'nest-winston';
import { Logger } from 'winston';

export interface EmailJob {
  to: string;
  subject: string;
  template: string;
  data: Record<string, any>;
  priority?: number;
  delay?: number;
}

@Injectable()
export class EmailQueueService {
  constructor(
    @InjectQueue('email') private readonly emailQueue: Queue,
    @Inject(WINSTON_MODULE_PROVIDER) private readonly logger: Logger,
  ) {}

  /**
   * Queue an email for sending
   */
  async queueEmail(emailJob: EmailJob): Promise<void> {
    try {
      await this.emailQueue.add('send-email', emailJob, {
        priority: emailJob.priority || 5, // Lower number = higher priority
        delay: emailJob.delay || 0,
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 2000,
        },
        removeOnComplete: 10, // Keep last 10 completed jobs
        removeOnFail: 5, // Keep last 5 failed jobs
      });

      this.logger.info('Email queued successfully', {
        to: emailJob.to,
        template: emailJob.template,
        priority: emailJob.priority,
      });
    } catch (error) {
      this.logger.error('Failed to queue email', {
        to: emailJob.to,
        template: emailJob.template,
        error: error.message,
      });
      throw error;
    }
  }

  /**
   * Queue a password reset email
   */
  async queuePasswordResetEmail(
    email: string,
    firstName: string,
    resetToken: string,
  ): Promise<void> {
    await this.queueEmail({
      to: email,
      subject: 'Password Reset Request',
      template: 'password-reset',
      data: {
        firstName,
        resetToken,
        resetUrl: `${process.env.FRONTEND_URL || 'http://localhost:3000'}/reset-password?token=${resetToken}`,
      },
      priority: 2, // High priority for security-related emails
    });
  }

  /**
   * Queue an invitation email
   */
  async queueInvitationEmail(
    email: string,
    firstName: string,
    lastName: string,
    role: string,
    invitationToken: string,
    inviterName: string,
  ): Promise<void> {
    await this.queueEmail({
      to: email,
      subject: 'Invitation to Judicial Case Management System',
      template: 'invitation',
      data: {
        firstName,
        lastName,
        fullName: `${firstName} ${lastName}`,
        role,
        invitationToken,
        inviterName,
        invitationUrl: `${process.env.FRONTEND_URL || 'http://localhost:3000'}/accept-invitation?token=${invitationToken}`,
      },
      priority: 3, // Medium-high priority
    });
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
        this.emailQueue.getWaiting(),
        this.emailQueue.getActive(),
        this.emailQueue.getCompleted(),
        this.emailQueue.getFailed(),
        this.emailQueue.getDelayed(),
      ]);

      return {
        waiting: waiting.length,
        active: active.length,
        completed: completed.length,
        failed: failed.length,
        delayed: delayed.length,
      };
    } catch (error) {
      this.logger.error('Failed to get queue stats', { error: error.message });
      throw error;
    }
  }

  /**
   * Clear failed jobs
   */
  async clearFailedJobs(): Promise<void> {
    try {
      await this.emailQueue.clean(0, 'failed');
      this.logger.info('Cleared failed email jobs');
    } catch (error) {
      this.logger.error('Failed to clear failed jobs', {
        error: error.message,
      });
      throw error;
    }
  }
}
