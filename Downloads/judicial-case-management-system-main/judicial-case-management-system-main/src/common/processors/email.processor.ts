import { Process, Processor } from '@nestjs/bull';
import { Injectable, Inject } from '@nestjs/common';
import { Job } from 'bull';
import { WINSTON_MODULE_PROVIDER } from 'nest-winston';
import { Logger } from 'winston';
import { EmailService } from '../services/email.service';
import { EmailJob } from '../services/email-queue.service';

@Processor('email')
@Injectable()
export class EmailProcessor {
  constructor(
    private readonly emailService: EmailService,
    @Inject(WINSTON_MODULE_PROVIDER) private readonly logger: Logger,
  ) {}

  @Process('send-email')
  async handleSendEmail(job: Job<EmailJob>): Promise<void> {
    const { data } = job;
    const { to, subject, template, data: emailData } = data;

    try {
      this.logger.info('Processing email job', {
        jobId: job.id,
        to,
        template,
        attempt: job.attemptsMade + 1,
      });

      let result;

      // Route to appropriate email method based on template
      switch (template) {
        case 'password-reset':
          result = await this.emailService.sendPasswordResetEmail(
            to,
            emailData.firstName,
            emailData.resetToken,
          );
          break;

        case 'invitation':
          result = await this.emailService.sendInvitationEmail(
            to,
            emailData.firstName,
            emailData.inviterName,
            emailData.invitationToken,
            emailData.role,
          );
          break;

        default:
          throw new Error(`Unknown email template: ${template}`);
      }

      if (!result.success) {
        throw new Error(`Email sending failed: ${result.error}`);
      }

      this.logger.info('Email sent successfully', {
        jobId: job.id,
        to,
        template,
        messageId: result.messageId,
      });
    } catch (error) {
      this.logger.error('Email processing failed', {
        jobId: job.id,
        to,
        template,
        error: error.message,
        attempt: job.attemptsMade + 1,
      });

      // If this is the last attempt, log it as a critical failure
      if (job.attemptsMade >= (job.opts.attempts || 3) - 1) {
        this.logger.error('Email permanently failed after all attempts', {
          jobId: job.id,
          to,
          template,
          totalAttempts: job.attemptsMade + 1,
        });
      }

      throw error; // Re-throw to mark job as failed
    }
  }
}
