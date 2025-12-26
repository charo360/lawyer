import { Injectable, Logger, Inject } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { ConfigService } from '@nestjs/config';
import { firstValueFrom } from 'rxjs';
import { WINSTON_MODULE_PROVIDER } from 'nest-winston';
import { Logger as WinstonLogger } from 'winston';

export interface EmailRecipient {
  name: string;
  email: string;
}

export interface EmailSender {
  name: string;
  email: string;
}

export interface EmailAttachment {
  name: string;
  content: string; // Base64 encoded content
  contentType?: string;
}

export interface SendEmailOptions {
  to: EmailRecipient[];
  cc?: EmailRecipient[];
  bcc?: EmailRecipient[];
  subject: string;
  htmlContent?: string;
  textContent?: string;
  templateId?: number;
  params?: Record<string, any>;
  attachments?: EmailAttachment[];
  replyTo?: EmailSender;
  tags?: string[];
  headers?: Record<string, string>;
}

export interface EmailResponse {
  messageId: string;
  success: boolean;
  error?: string;
}

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private readonly apiUrl = 'https://api.brevo.com/v3/smtp/email';
  private readonly defaultSender: EmailSender;

  constructor(
    private readonly httpService: HttpService,
    private readonly configService: ConfigService,
    @Inject(WINSTON_MODULE_PROVIDER)
    private readonly winstonLogger: WinstonLogger,
  ) {
    this.defaultSender = {
      name: 'Judicial Case Management System',
      email: 'noreplyjudicialcase@paya.co.ke',
    };
  }

  async sendEmail(options: SendEmailOptions): Promise<EmailResponse> {
    try {
      const emailData = this.buildEmailPayload(options);

      this.logger.log(
        `Sending email to: ${options.to.map((r) => r.email).join(', ')}`,
      );
      this.winstonLogger.info('Email send attempt', {
        to: options.to.map((r) => r.email),
        subject: options.subject,
        templateId: options.templateId,
      });

      const response = await firstValueFrom(
        this.httpService.post(this.apiUrl, emailData, {
          headers: this.getHeaders(),
        }),
      );

      const result: EmailResponse = {
        messageId: response.data.messageId || 'unknown',
        success: true,
      };

      this.winstonLogger.info('Email sent successfully', {
        messageId: result.messageId,
        to: options.to.map((r) => r.email),
      });

      return result;
    } catch (error) {
      const errorMessage = this.extractErrorMessage(error);

      this.logger.error(`Failed to send email: ${errorMessage}`, error.stack);
      this.winstonLogger.error('Email send failed', {
        error: errorMessage,
        to: options.to.map((r) => r.email),
        subject: options.subject,
      });

      return {
        messageId: '',
        success: false,
        error: errorMessage,
      };
    }
  }

  async sendInvitationEmail(
    recipientEmail: string,
    recipientName: string,
    inviterName: string,
    invitationToken: string,
    role: string,
  ): Promise<EmailResponse> {
    const acceptUrl = `${this.configService.get('FRONTEND_URL')}/accept-invitation?token=${invitationToken}`;

    const htmlContent = `
      <!DOCTYPE html>
      <html>
        <head>
          <style>
            body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
            .container { max-width: 600px; margin: 0 auto; padding: 20px; }
            .header { background: #1e3a8a; color: white; padding: 20px; text-align: center; }
            .content { padding: 30px 20px; background: #f9f9f9; }
            .button { 
              display: inline-block; 
              background: #059669; 
              color: white; 
              padding: 12px 30px; 
              text-decoration: none; 
              border-radius: 5px;
              margin: 20px 0;
              font-weight: 600;
            }
            .footer { padding: 20px; text-align: center; color: #475569; font-size: 12px; }
          </style>
        </head>
        <body>
          <div class="container">
            <div class="header">
              <h1>Judicial Case Management System</h1>
              <p>Invitation to Join</p>
            </div>
            <div class="content">
              <h2>Hello ${recipientName},</h2>
              <p>You have been invited by <strong>${inviterName}</strong> to join the Judicial Case Management System as a <strong>${role}</strong>.</p>
              
              <p>This system will help you:</p>
              <ul>
                <li>Manage cases efficiently</li>
                <li>Process documents with AI assistance</li>
                <li>Track case deadlines and compliance</li>
                <li>Access legal research and insights</li>
              </ul>

              <p>To accept this invitation and set up your account, please click the button below:</p>
              
              <div style="text-align: center;">
                <a href="${acceptUrl}" class="button">Accept Invitation</a>
              </div>
              
              <p><small>This invitation will expire in 7 days. If you're unable to click the button, copy and paste this link into your browser:</small></p>
              <p><small>${acceptUrl}</small></p>
            </div>
            <div class="footer">
              <p>This is an automated message from the Judicial Case Management System.</p>
              <p>Please do not reply to this email.</p>
            </div>
          </div>
        </body>
      </html>
    `;

    return this.sendEmail({
      to: [{ name: recipientName, email: recipientEmail }],
      subject: `Invitation to Join Judicial Case Management System - ${role} Role`,
      htmlContent,
      tags: ['invitation', 'user-registration'],
    });
  }

  async sendPasswordResetEmail(
    recipientEmail: string,
    recipientName: string,
    resetToken: string,
  ): Promise<EmailResponse> {
    const resetUrl = `${this.configService.get('FRONTEND_URL')}/reset-password?token=${resetToken}`;

    const htmlContent = `
      <!DOCTYPE html>
      <html>
        <head>
          <style>
            body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
            .container { max-width: 600px; margin: 0 auto; padding: 20px; }
            .header { background: #dc2626; color: white; padding: 20px; text-align: center; }
            .content { padding: 30px 20px; background: #f9f9f9; }
            .button { 
              display: inline-block; 
              background: #dc2626; 
              color: white; 
              padding: 12px 30px; 
              text-decoration: none; 
              border-radius: 5px;
              margin: 20px 0;
              font-weight: 600;
            }
            .warning { background: #fef3c7; border: 1px solid #d97706; padding: 15px; border-radius: 5px; margin: 20px 0; color: #92400e; }
            .footer { padding: 20px; text-align: center; color: #475569; font-size: 12px; }
          </style>
        </head>
        <body>
          <div class="container">
            <div class="header">
              <h1>Password Reset Request</h1>
              <p>Judicial Case Management System</p>
            </div>
            <div class="content">
              <h2>Hello ${recipientName},</h2>
              <p>We received a request to reset the password for your account. If you made this request, click the button below to reset your password:</p>
              
              <div style="text-align: center;">
                <a href="${resetUrl}" class="button">Reset Password</a>
              </div>
              
              <div class="warning">
                <strong>Security Notice:</strong>
                <ul>
                  <li>This link will expire in 1 hour for security reasons</li>
                  <li>If you didn't request this reset, please ignore this email</li>
                  <li>Never share this reset link with anyone</li>
                </ul>
              </div>
              
              <p><small>If you're unable to click the button, copy and paste this link into your browser:</small></p>
              <p><small>${resetUrl}</small></p>
            </div>
            <div class="footer">
              <p>This is an automated security message from the Judicial Case Management System.</p>
              <p>Please do not reply to this email.</p>
            </div>
          </div>
        </body>
      </html>
    `;

    return this.sendEmail({
      to: [{ name: recipientName, email: recipientEmail }],
      subject: 'Password Reset Request - Judicial Case Management System',
      htmlContent,
      tags: ['password-reset', 'security'],
    });
  }

  async sendOtpEmail(
    recipientEmail: string,
    recipientName: string,
    otpCode: string,
    expiresInMinutes: number,
    ipAddress?: string,
  ): Promise<EmailResponse> {
    const currentTime = new Date().toLocaleString('en-KE', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Africa/Nairobi',
    });

    const htmlContent = `
      <!DOCTYPE html>
      <html>
        <head>
          <style>
            body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
            .container { max-width: 600px; margin: 0 auto; padding: 20px; }
            .header { background: #1e3a8a; color: white; padding: 20px; text-align: center; }
            .content { padding: 30px 20px; background: #f9f9f9; }
            .otp-box {
              background: white;
              border: 3px solid #059669;
              padding: 30px;
              text-align: center;
              margin: 30px 0;
              border-radius: 10px;
            }
            .otp-code {
              font-size: 42px;
              font-weight: bold;
              color: #1e3a8a;
              letter-spacing: 8px;
              font-family: 'Courier New', monospace;
            }
            .warning { background: #fef3c7; border: 1px solid #d97706; padding: 15px; border-radius: 5px; margin: 20px 0; color: #92400e; }
            .security-info { background: #e0f2fe; border-left: 4px solid #0284c7; padding: 15px; margin: 20px 0; }
            .footer { padding: 20px; text-align: center; color: #475569; font-size: 12px; }
          </style>
        </head>
        <body>
          <div class="container">
            <div class="header">
              <h1>Login Verification Code</h1>
              <p>Judicial Case Management System</p>
            </div>
            <div class="content">
              <h2>Hello ${recipientName},</h2>
              <p>You are attempting to log in to your Judicial Case Management System account. Please use the verification code below to complete your login:</p>

              <div class="otp-box">
                <p style="margin: 0 0 10px 0; font-size: 14px; color: #64748b;">Your OTP Code</p>
                <div class="otp-code">${otpCode}</div>
                <p style="margin: 10px 0 0 0; font-size: 14px; color: #64748b;">Valid for ${expiresInMinutes} minutes</p>
              </div>

              <div class="warning">
                <strong>Security Alert:</strong>
                <ul style="margin: 10px 0;">
                  <li>This code will expire in ${expiresInMinutes} minutes</li>
                  <li>Never share this code with anyone, including system administrators</li>
                  <li>If you didn't attempt to log in, please contact your system administrator immediately</li>
                </ul>
              </div>

              <div class="security-info">
                <strong>Login Attempt Details:</strong>
                <p style="margin: 5px 0;"><strong>Time:</strong> ${currentTime} (EAT)</p>
                ${ipAddress ? `<p style="margin: 5px 0;"><strong>IP Address:</strong> ${ipAddress}</p>` : ''}
                <p style="margin: 5px 0; font-size: 12px;">If this wasn't you, please secure your account immediately.</p>
              </div>

              <p style="margin-top: 30px; font-size: 14px; color: #64748b;">After entering this code, you will be granted access to the Judicial Case Management System.</p>
            </div>
            <div class="footer">
              <p>This is an automated security message from the Judicial Case Management System.</p>
              <p>Please do not reply to this email.</p>
              <p style="margin-top: 10px;">© ${new Date().getFullYear()} Judicial Case Management System. All rights reserved.</p>
            </div>
          </div>
        </body>
      </html>
    `;

    return this.sendEmail({
      to: [{ name: recipientName, email: recipientEmail }],
      subject: `Your Login Verification Code: ${otpCode} - Judicial Case Management System`,
      htmlContent,
      tags: ['otp', 'authentication', 'security', '2fa'],
    });
  }

  async sendCaseDeadlineAlert(
    recipientEmail: string,
    recipientName: string,
    caseNumber: string,
    caseTitle: string,
    daysRemaining: number,
    rulingDeadline: Date,
  ): Promise<EmailResponse> {
    const urgencyLevel =
      daysRemaining <= 3 ? 'URGENT' : daysRemaining <= 7 ? 'HIGH' : 'NORMAL';
    const urgencyColor =
      urgencyLevel === 'URGENT'
        ? '#dc2626'
        : urgencyLevel === 'HIGH'
          ? '#d97706'
          : '#1e3a8a';

    const htmlContent = `
      <!DOCTYPE html>
      <html>
        <head>
          <style>
            body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
            .container { max-width: 600px; margin: 0 auto; padding: 20px; }
            .header { background: ${urgencyColor}; color: white; padding: 20px; text-align: center; }
            .content { padding: 30px 20px; background: #f9f9f9; }
            .case-info { background: white; border-left: 4px solid ${urgencyColor}; padding: 15px; margin: 20px 0; }
            .days-remaining { font-size: 24px; font-weight: bold; color: ${urgencyColor}; text-align: center; margin: 20px 0; }
            .footer { padding: 20px; text-align: center; color: #475569; font-size: 12px; }
          </style>
        </head>
        <body>
          <div class="container">
            <div class="header">
              <h1>Case Deadline Alert</h1>
              <p>${urgencyLevel} Priority</p>
            </div>
            <div class="content">
              <h2>Dear ${recipientName},</h2>
              <p>This is a reminder about an approaching ruling deadline for one of your assigned cases.</p>
              
              <div class="case-info">
                <h3>Case Details:</h3>
                <p><strong>Case Number:</strong> ${caseNumber}</p>
                <p><strong>Case Title:</strong> ${caseTitle}</p>
                <p><strong>Ruling Deadline:</strong> ${rulingDeadline.toLocaleDateString(
                  'en-KE',
                  {
                    weekday: 'long',
                    year: 'numeric',
                    month: 'long',
                    day: 'numeric',
                  },
                )}</p>
              </div>
              
              <div class="days-remaining">
                ${daysRemaining} ${daysRemaining === 1 ? 'day' : 'days'} remaining
              </div>
              
              <p>Please ensure that you complete your ruling within the statutory 30-day requirement to maintain compliance with judicial deadlines.</p>
            </div>
            <div class="footer">
              <p>This is an automated reminder from the Judicial Case Management System.</p>
              <p>Please do not reply to this email.</p>
            </div>
          </div>
        </body>
      </html>
    `;

    return this.sendEmail({
      to: [{ name: recipientName, email: recipientEmail }],
      subject: `${urgencyLevel}: Case Deadline Alert - ${caseNumber} (${daysRemaining} days remaining)`,
      htmlContent,
      tags: ['deadline-alert', 'case-management', urgencyLevel.toLowerCase()],
    });
  }

  private buildEmailPayload(options: SendEmailOptions): any {
    const payload: any = {
      sender: this.defaultSender,
      to: options.to,
      subject: options.subject,
    };

    if (options.cc?.length) payload.cc = options.cc;
    if (options.bcc?.length) payload.bcc = options.bcc;
    if (options.replyTo) payload.replyTo = options.replyTo;
    if (options.htmlContent) payload.htmlContent = options.htmlContent;
    if (options.textContent) payload.textContent = options.textContent;
    if (options.templateId) payload.templateId = options.templateId;
    if (options.params) payload.params = options.params;
    if (options.attachments?.length) payload.attachment = options.attachments;
    if (options.tags?.length) payload.tags = options.tags;
    if (options.headers) payload.headers = options.headers;

    return payload;
  }

  private getHeaders(): Record<string, string> {
    return {
      accept: 'application/json',
      'api-key': this.configService.get<string>('BREVO_API_KEY') || '',
      'content-type': 'application/json',
    };
  }

  private extractErrorMessage(error: any): string {
    if (error.response?.data?.message) {
      return error.response.data.message;
    }
    if (error.response?.data?.error) {
      return error.response.data.error;
    }
    if (error.message) {
      return error.message;
    }
    return 'Unknown email service error';
  }
}
