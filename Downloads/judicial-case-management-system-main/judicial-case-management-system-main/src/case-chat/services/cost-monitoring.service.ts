import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import {
  EmailService,
  EmailRecipient,
} from '../../common/services/email.service';
import { UsageTrackingService, UsageStats } from './usage-tracking.service';

export interface CostThreshold {
  id: string;
  name: string;
  description: string;
  thresholdType: 'daily' | 'weekly' | 'monthly';
  thresholdAmount: number; // USD
  alertRecipients: string[]; // Email addresses
  enabled: boolean;
  notificationLevel: 'info' | 'warning' | 'critical';
}

export interface CostAlert {
  id: string;
  thresholdId: string;
  thresholdName: string;
  currentUsage: number;
  thresholdAmount: number;
  usagePercentage: number;
  alertLevel: 'warning' | 'critical';
  period: string;
  timestamp: Date;
  caseBreakdown?: Array<{
    caseId: string;
    cost: number;
    tokens: number;
  }>;
  modelBreakdown?: Record<string, { cost: number; tokens: number }>;
}

@Injectable()
export class CostMonitoringService {
  private readonly logger = new Logger(CostMonitoringService.name);

  // Default cost thresholds - can be configured per deployment
  private readonly defaultThresholds: Omit<CostThreshold, 'id'>[] = [
    {
      name: 'Daily High Usage',
      description: 'Alert when daily costs exceed $50',
      thresholdType: 'daily',
      thresholdAmount: 50.0,
      alertRecipients: [],
      enabled: true,
      notificationLevel: 'warning',
    },
    {
      name: 'Daily Critical Usage',
      description: 'Critical alert when daily costs exceed $100',
      thresholdType: 'daily',
      thresholdAmount: 100.0,
      alertRecipients: [],
      enabled: true,
      notificationLevel: 'critical',
    },
    {
      name: 'Weekly High Usage',
      description: 'Alert when weekly costs exceed $300',
      thresholdType: 'weekly',
      thresholdAmount: 300.0,
      alertRecipients: [],
      enabled: true,
      notificationLevel: 'warning',
    },
    {
      name: 'Monthly Budget Exceeded',
      description: 'Alert when monthly costs exceed $1000',
      thresholdType: 'monthly',
      thresholdAmount: 1000.0,
      alertRecipients: [],
      enabled: true,
      notificationLevel: 'critical',
    },
  ];

  private readonly adminEmails: string[] = [
    // These should be loaded from environment variables
    process.env.ADMIN_EMAIL || 'admin@judiciary.go.ke',
    process.env.TECH_TEAM_EMAIL || 'tech@judiciary.go.ke',
  ].filter(Boolean);

  constructor(
    private readonly emailService: EmailService,
    private readonly usageTrackingService: UsageTrackingService,
  ) {}

  /**
   * Check all thresholds and send alerts if necessary
   */
  async checkAllThresholds(): Promise<CostAlert[]> {
    const alerts: CostAlert[] = [];

    try {
      this.logger.log('Checking all cost thresholds');

      const thresholds = await this.getActiveThresholds();

      for (const threshold of thresholds) {
        const alert = await this.checkThreshold(threshold);
        if (alert) {
          alerts.push(alert);
          await this.sendCostAlert(alert);
        }
      }

      this.logger.log(
        `Cost threshold check completed. ${alerts.length} alerts generated`,
      );
    } catch (error) {
      this.logger.error('Failed to check cost thresholds', error.stack);
    }

    return alerts;
  }

  /**
   * Check a specific threshold
   */
  private async checkThreshold(
    threshold: CostThreshold,
  ): Promise<CostAlert | null> {
    try {
      const { startDate, endDate, period } = this.getDateRangeForThreshold(
        threshold.thresholdType,
      );

      // Get usage stats for the period
      const systemStats = await this.usageTrackingService.getSystemUsageStats(
        startDate,
        endDate,
      );
      const currentUsage = systemStats.totalCost;
      const usagePercentage = (currentUsage / threshold.thresholdAmount) * 100;

      // Check if threshold is exceeded
      if (currentUsage <= threshold.thresholdAmount) {
        return null; // No alert needed
      }

      // Determine alert level
      const alertLevel: 'warning' | 'critical' =
        threshold.notificationLevel === 'critical' || usagePercentage >= 150
          ? 'critical'
          : 'warning';

      // Get case breakdown for context
      const topSpendingCases =
        await this.usageTrackingService.getTopSpendingCases(
          10,
          startDate,
          endDate,
        );

      const alert: CostAlert = {
        id: `alert_${threshold.id}_${Date.now()}`,
        thresholdId: threshold.id,
        thresholdName: threshold.name,
        currentUsage,
        thresholdAmount: threshold.thresholdAmount,
        usagePercentage,
        alertLevel,
        period,
        timestamp: new Date(),
        caseBreakdown: topSpendingCases.map((c) => ({
          caseId: c.caseId,
          cost: c.totalCost,
          tokens: c.totalTokens,
        })),
        modelBreakdown: systemStats.modelBreakdown,
      };

      this.logger.warn(`Cost threshold exceeded: ${threshold.name}`, {
        currentUsage: currentUsage.toFixed(2),
        threshold: threshold.thresholdAmount.toFixed(2),
        percentage: usagePercentage.toFixed(1),
      });

      return alert;
    } catch (error) {
      this.logger.error(
        `Failed to check threshold ${threshold.name}`,
        error.stack,
      );
      return null;
    }
  }

  /**
   * Send cost alert via email
   */
  private async sendCostAlert(alert: CostAlert): Promise<void> {
    try {
      const recipients: EmailRecipient[] = [
        ...this.adminEmails.map((email) => ({ name: 'System Admin', email })),
        // Add threshold-specific recipients here if needed
      ];

      const subject = `🚨 ${alert.alertLevel.toUpperCase()}: Cost Threshold Exceeded - ${alert.thresholdName}`;

      const htmlContent = this.generateAlertEmailHTML(alert);
      const textContent = this.generateAlertEmailText(alert);

      await this.emailService.sendEmail({
        to: recipients,
        subject,
        htmlContent,
        textContent,
        tags: ['cost-monitoring', alert.alertLevel, alert.thresholdId],
        headers: {
          'X-Alert-Type': 'cost-monitoring',
          'X-Alert-Level': alert.alertLevel,
          'X-Alert-Period': alert.period,
        },
      });

      this.logger.log(`Cost alert email sent for ${alert.thresholdName}`);
    } catch (error) {
      this.logger.error('Failed to send cost alert email', error.stack);
    }
  }

  /**
   * Generate HTML content for alert email
   */
  private generateAlertEmailHTML(alert: CostAlert): string {
    const alertColor = alert.alertLevel === 'critical' ? '#dc3545' : '#fd7e14';

    return `
      <!DOCTYPE html>
      <html>
      <head>
        <style>
          body { font-family: Arial, sans-serif; margin: 0; padding: 20px; background-color: #f8f9fa; }
          .container { background-color: white; padding: 30px; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); max-width: 600px; margin: 0 auto; }
          .header { background-color: ${alertColor}; color: white; padding: 20px; border-radius: 8px 8px 0 0; margin: -30px -30px 20px -30px; text-align: center; }
          .metric { background-color: #f8f9fa; padding: 15px; margin: 10px 0; border-radius: 5px; }
          .metric-label { font-weight: bold; color: #6c757d; font-size: 12px; text-transform: uppercase; }
          .metric-value { font-size: 24px; font-weight: bold; color: #212529; margin-top: 5px; }
          .breakdown { margin: 20px 0; }
          .breakdown-item { padding: 8px 12px; margin: 5px 0; background-color: #e9ecef; border-radius: 4px; }
          .footer { margin-top: 30px; padding-top: 20px; border-top: 1px solid #dee2e6; color: #6c757d; font-size: 12px; }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <h1 style="margin: 0; font-size: 24px;">⚠️ Cost Alert: ${alert.thresholdName}</h1>
            <p style="margin: 10px 0 0 0; opacity: 0.9;">OpenAI API usage has exceeded the configured threshold</p>
          </div>

          <div style="display: flex; gap: 20px; margin: 20px 0;">
            <div class="metric" style="flex: 1;">
              <div class="metric-label">Current Usage</div>
              <div class="metric-value">$${alert.currentUsage.toFixed(2)}</div>
            </div>
            <div class="metric" style="flex: 1;">
              <div class="metric-label">Threshold</div>
              <div class="metric-value">$${alert.thresholdAmount.toFixed(2)}</div>
            </div>
            <div class="metric" style="flex: 1;">
              <div class="metric-label">Over Threshold</div>
              <div class="metric-value" style="color: ${alertColor};">${alert.usagePercentage.toFixed(1)}%</div>
            </div>
          </div>

          <div class="breakdown">
            <h3>Top Spending Cases (${alert.period})</h3>
            ${
              alert.caseBreakdown
                ?.slice(0, 5)
                .map(
                  (item) => `
              <div class="breakdown-item">
                <strong>Case ${item.caseId.slice(-8)}</strong>: $${item.cost.toFixed(2)} (${item.tokens.toLocaleString()} tokens)
              </div>
            `,
                )
                .join('') || '<p>No case breakdown available</p>'
            }
          </div>

          <div class="breakdown">
            <h3>Model Breakdown</h3>
            ${Object.entries(alert.modelBreakdown || {})
              .map(
                ([model, data]) => `
              <div class="breakdown-item">
                <strong>${model}</strong>: $${data.cost.toFixed(2)} (${data.tokens.toLocaleString()} tokens)
              </div>
            `,
              )
              .join('')}
          </div>

          <div class="footer">
            <p><strong>Alert generated:</strong> ${alert.timestamp.toISOString()}</p>
            <p><strong>Period:</strong> ${alert.period}</p>
            <p><strong>System:</strong> Judicial Case Management System - Cost Monitoring</p>
          </div>
        </div>
      </body>
      </html>
    `;
  }

  /**
   * Generate plain text content for alert email
   */
  private generateAlertEmailText(alert: CostAlert): string {
    return `
COST ALERT: ${alert.thresholdName}

OpenAI API usage has exceeded the configured threshold.

USAGE SUMMARY:
- Current Usage: $${alert.currentUsage.toFixed(2)}
- Threshold: $${alert.thresholdAmount.toFixed(2)}
- Over Threshold: ${alert.usagePercentage.toFixed(1)}%
- Period: ${alert.period}
- Alert Level: ${alert.alertLevel.toUpperCase()}

TOP SPENDING CASES:
${
  alert.caseBreakdown
    ?.slice(0, 5)
    .map(
      (item) =>
        `- Case ${item.caseId.slice(-8)}: $${item.cost.toFixed(2)} (${item.tokens.toLocaleString()} tokens)`,
    )
    .join('\n') || '- No case breakdown available'
}

MODEL BREAKDOWN:
${Object.entries(alert.modelBreakdown || {})
  .map(
    ([model, data]) =>
      `- ${model}: $${data.cost.toFixed(2)} (${data.tokens.toLocaleString()} tokens)`,
  )
  .join('\n')}

Alert generated: ${alert.timestamp.toISOString()}
System: Judicial Case Management System - Cost Monitoring
    `.trim();
  }

  /**
   * Get date range for threshold type
   */
  private getDateRangeForThreshold(type: 'daily' | 'weekly' | 'monthly'): {
    startDate: Date;
    endDate: Date;
    period: string;
  } {
    const endDate = new Date();
    const startDate = new Date();

    switch (type) {
      case 'daily':
        startDate.setHours(0, 0, 0, 0);
        endDate.setHours(23, 59, 59, 999);
        return {
          startDate,
          endDate,
          period: `Today (${startDate.toDateString()})`,
        };

      case 'weekly':
        startDate.setDate(startDate.getDate() - 7);
        return {
          startDate,
          endDate,
          period: `Past 7 days (${startDate.toDateString()} - ${endDate.toDateString()})`,
        };

      case 'monthly':
        startDate.setMonth(startDate.getMonth() - 1);
        return {
          startDate,
          endDate,
          period: `Past 30 days (${startDate.toDateString()} - ${endDate.toDateString()})`,
        };

      default:
        throw new Error(`Unknown threshold type: ${type}`);
    }
  }

  /**
   * Get active thresholds (for now, use defaults)
   */
  private async getActiveThresholds(): Promise<CostThreshold[]> {
    // In a real implementation, these would be stored in database and configurable
    return this.defaultThresholds.map((threshold) => ({
      ...threshold,
      id: `default_${threshold.name.replace(/\s+/g, '_').toLowerCase()}`,
      alertRecipients: [...this.adminEmails],
    }));
  }

  /**
   * Automated cost monitoring (runs every hour)
   */
  @Cron(CronExpression.EVERY_HOUR)
  async automatedCostMonitoring(): Promise<void> {
    this.logger.log('Running automated cost monitoring check');

    try {
      const alerts = await this.checkAllThresholds();

      if (alerts.length > 0) {
        this.logger.warn(`Generated ${alerts.length} cost alerts`);
      } else {
        this.logger.log('No cost alerts generated - usage within thresholds');
      }
    } catch (error) {
      this.logger.error('Automated cost monitoring failed', error.stack);
    }
  }

  /**
   * Get cost monitoring dashboard data
   */
  async getCostMonitoringDashboard(): Promise<{
    currentUsage: {
      today: number;
      week: number;
      month: number;
    };
    thresholds: CostThreshold[];
    recentAlerts: number;
    systemStats: UsageStats & { caseCount: number; userCount: number };
  }> {
    try {
      const now = new Date();
      const todayStart = new Date(now);
      todayStart.setHours(0, 0, 0, 0);

      const weekStart = new Date(now);
      weekStart.setDate(weekStart.getDate() - 7);

      const monthStart = new Date(now);
      monthStart.setMonth(monthStart.getMonth() - 1);

      const [todayStats, weekStats, monthStats, systemStats] =
        await Promise.all([
          this.usageTrackingService.getSystemUsageStats(todayStart, now),
          this.usageTrackingService.getSystemUsageStats(weekStart, now),
          this.usageTrackingService.getSystemUsageStats(monthStart, now),
          this.usageTrackingService.getSystemUsageStats(),
        ]);

      return {
        currentUsage: {
          today: todayStats.totalCost,
          week: weekStats.totalCost,
          month: monthStats.totalCost,
        },
        thresholds: await this.getActiveThresholds(),
        recentAlerts: 0, // Would track recent alerts from database
        systemStats,
      };
    } catch (error) {
      this.logger.error('Failed to get cost monitoring dashboard', error.stack);
      throw error;
    }
  }

  /**
   * Manually trigger cost monitoring check
   */
  async triggerCostCheck(): Promise<CostAlert[]> {
    this.logger.log('Manually triggered cost monitoring check');
    return this.checkAllThresholds();
  }
}
