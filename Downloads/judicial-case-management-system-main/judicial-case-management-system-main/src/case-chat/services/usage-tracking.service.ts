import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';

export interface ConversationUsage {
  caseId: string;
  userId: string;
  threadId: string;
  runId: string;
  tokensUsed: number;
  model: string;
  responseTime: number;
  timestamp?: Date;
}

export interface UsageStats {
  totalTokens: number;
  totalCost: number;
  totalRequests: number;
  avgResponseTime: number;
  modelBreakdown: Record<
    string,
    {
      tokens: number;
      cost: number;
      requests: number;
    }
  >;
}

@Injectable()
export class UsageTrackingService {
  private readonly logger = new Logger(UsageTrackingService.name);

  // OpenAI pricing per 1K tokens (as of latest pricing)
  private readonly modelPricing: Record<
    string,
    { input: number; output: number }
  > = {
    'gpt-4-turbo-preview': { input: 0.01, output: 0.03 },
    'gpt-4': { input: 0.03, output: 0.06 },
    'gpt-3.5-turbo': { input: 0.0015, output: 0.002 },
  };

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Track conversation usage for cost monitoring
   */
  async trackConversation(usage: ConversationUsage): Promise<void> {
    try {
      const cost = this.calculateCost(usage.tokensUsed, usage.model);

      // Check if thread exists in database before creating usage record
      let threadExists = false;
      if (usage.threadId) {
        const thread = await this.prisma.thread.findUnique({
          where: { id: usage.threadId },
          select: { id: true },
        });
        threadExists = !!thread;
      }

      // Create usage record with or without threadId based on existence
      const usageData: any = {
        caseId: usage.caseId,
        userId: usage.userId,
        runId: usage.runId,
        model: usage.model,
        tokensUsed: usage.tokensUsed,
        estimatedCost: cost,
        responseTime: usage.responseTime,
        timestamp: usage.timestamp || new Date(),
      };

      // Only include threadId if thread exists in database
      if (threadExists) {
        usageData.threadId = usage.threadId;
        this.logger.debug(
          `Thread ${usage.threadId} exists in database, including in usage tracking`,
        );
      } else if (usage.threadId) {
        this.logger.warn(
          `Thread ${usage.threadId} not found in database, excluding from usage tracking`,
        );
      }

      await this.prisma.conversationUsage.create({
        data: usageData,
      });

      this.logger.debug(
        `Tracked usage: Case ${usage.caseId}, ${usage.tokensUsed} tokens, $${cost.toFixed(4)}`,
      );
    } catch (error) {
      this.logger.error(
        `Failed to track conversation usage: ${error.message}`,
        error.stack,
      );
      // Don't throw error as this shouldn't break the main flow
    }
  }

  /**
   * Get usage statistics for a specific case
   */
  async getCaseUsageStats(
    caseId: string,
    startDate?: Date,
    endDate?: Date,
  ): Promise<UsageStats> {
    try {
      const whereClause: any = { caseId };

      if (startDate || endDate) {
        whereClause.timestamp = {};
        if (startDate) whereClause.timestamp.gte = startDate;
        if (endDate) whereClause.timestamp.lte = endDate;
      }

      const usageRecords = await this.prisma.conversationUsage.findMany({
        where: whereClause,
        select: {
          tokensUsed: true,
          estimatedCost: true,
          responseTime: true,
          model: true,
        },
      });

      return this.calculateStats(usageRecords);
    } catch (error) {
      this.logger.error(
        `Failed to get case usage stats: ${error.message}`,
        error.stack,
      );
      throw new Error(`Failed to get usage statistics: ${error.message}`);
    }
  }

  /**
   * Get usage statistics for a specific user
   */
  async getUserUsageStats(
    userId: string,
    startDate?: Date,
    endDate?: Date,
  ): Promise<UsageStats> {
    try {
      const whereClause: any = { userId };

      if (startDate || endDate) {
        whereClause.timestamp = {};
        if (startDate) whereClause.timestamp.gte = startDate;
        if (endDate) whereClause.timestamp.lte = endDate;
      }

      const usageRecords = await this.prisma.conversationUsage.findMany({
        where: whereClause,
        select: {
          tokensUsed: true,
          estimatedCost: true,
          responseTime: true,
          model: true,
        },
      });

      return this.calculateStats(usageRecords);
    } catch (error) {
      this.logger.error(
        `Failed to get user usage stats: ${error.message}`,
        error.stack,
      );
      throw new Error(`Failed to get usage statistics: ${error.message}`);
    }
  }

  /**
   * Get overall system usage statistics
   */
  async getSystemUsageStats(
    startDate?: Date,
    endDate?: Date,
  ): Promise<UsageStats & { caseCount: number; userCount: number }> {
    try {
      const whereClause: any = {};

      if (startDate || endDate) {
        whereClause.timestamp = {};
        if (startDate) whereClause.timestamp.gte = startDate;
        if (endDate) whereClause.timestamp.lte = endDate;
      }

      const [usageRecords, caseCount, userCount] = await Promise.all([
        this.prisma.conversationUsage.findMany({
          where: whereClause,
          select: {
            tokensUsed: true,
            estimatedCost: true,
            responseTime: true,
            model: true,
          },
        }),
        this.prisma.conversationUsage
          .findMany({
            where: whereClause,
            distinct: ['caseId'],
            select: { caseId: true },
          })
          .then((records) => records.length),
        this.prisma.conversationUsage
          .findMany({
            where: whereClause,
            distinct: ['userId'],
            select: { userId: true },
          })
          .then((records) => records.length),
      ]);

      const stats = this.calculateStats(usageRecords);

      return {
        ...stats,
        caseCount,
        userCount,
      };
    } catch (error) {
      this.logger.error(
        `Failed to get system usage stats: ${error.message}`,
        error.stack,
      );
      throw new Error(`Failed to get usage statistics: ${error.message}`);
    }
  }

  /**
   * Get top spending cases
   */
  async getTopSpendingCases(
    limit: number = 10,
    startDate?: Date,
    endDate?: Date,
  ): Promise<
    Array<{
      caseId: string;
      totalCost: number;
      totalTokens: number;
      requestCount: number;
    }>
  > {
    try {
      const whereClause: any = {};

      if (startDate || endDate) {
        whereClause.timestamp = {};
        if (startDate) whereClause.timestamp.gte = startDate;
        if (endDate) whereClause.timestamp.lte = endDate;
      }

      const results = await this.prisma.conversationUsage.groupBy({
        by: ['caseId'],
        where: whereClause,
        _sum: {
          tokensUsed: true,
          estimatedCost: true,
        },
        _count: {
          id: true,
        },
        orderBy: {
          _sum: {
            estimatedCost: 'desc',
          },
        },
        take: limit,
      });

      return results.map((result) => ({
        caseId: result.caseId,
        totalCost: Number(result._sum.estimatedCost) || 0,
        totalTokens: result._sum.tokensUsed || 0,
        requestCount: result._count.id,
      }));
    } catch (error) {
      this.logger.error(
        `Failed to get top spending cases: ${error.message}`,
        error.stack,
      );
      throw new Error(`Failed to get top spending cases: ${error.message}`);
    }
  }

  /**
   * Check if case usage exceeds threshold
   */
  async checkCostThreshold(
    caseId: string,
    thresholdAmount: number,
  ): Promise<{ exceeded: boolean; currentCost: number; threshold: number }> {
    try {
      const stats = await this.getCaseUsageStats(caseId);
      const exceeded = stats.totalCost > thresholdAmount;

      if (exceeded) {
        this.logger.warn(
          `Case ${caseId} has exceeded cost threshold: $${stats.totalCost.toFixed(4)} > $${thresholdAmount}`,
        );
      }

      return {
        exceeded,
        currentCost: stats.totalCost,
        threshold: thresholdAmount,
      };
    } catch (error) {
      this.logger.error(
        `Failed to check cost threshold: ${error.message}`,
        error.stack,
      );
      throw new Error(`Failed to check cost threshold: ${error.message}`);
    }
  }

  /**
   * Calculate cost based on tokens and model
   */
  private calculateCost(tokens: number, model: string): number {
    const pricing = this.modelPricing[model];
    if (!pricing) {
      this.logger.warn(
        `Unknown model pricing: ${model}, using gpt-4-turbo-preview pricing`,
      );
      return this.calculateCost(tokens, 'gpt-4-turbo-preview');
    }

    // For simplicity, assuming 75% input tokens, 25% output tokens
    const inputTokens = Math.floor(tokens * 0.75);
    const outputTokens = tokens - inputTokens;

    const inputCost = (inputTokens / 1000) * pricing.input;
    const outputCost = (outputTokens / 1000) * pricing.output;

    return inputCost + outputCost;
  }

  /**
   * Calculate statistics from usage records
   */
  private calculateStats(usageRecords: any[]): UsageStats {
    const totalTokens = usageRecords.reduce(
      (sum, record) => sum + record.tokensUsed,
      0,
    );
    const totalCost = usageRecords.reduce(
      (sum, record) => sum + Number(record.estimatedCost),
      0,
    );
    const totalRequests = usageRecords.length;
    const totalResponseTime = usageRecords.reduce(
      (sum, record) => sum + record.responseTime,
      0,
    );
    const avgResponseTime =
      totalRequests > 0 ? totalResponseTime / totalRequests : 0;

    const modelBreakdown: Record<
      string,
      { tokens: number; cost: number; requests: number }
    > = {};

    usageRecords.forEach((record) => {
      if (!modelBreakdown[record.model]) {
        modelBreakdown[record.model] = { tokens: 0, cost: 0, requests: 0 };
      }

      modelBreakdown[record.model].tokens += record.tokensUsed;
      modelBreakdown[record.model].cost += Number(record.estimatedCost);
      modelBreakdown[record.model].requests += 1;
    });

    return {
      totalTokens,
      totalCost,
      totalRequests,
      avgResponseTime,
      modelBreakdown,
    };
  }
}
