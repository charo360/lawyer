import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { AssistantService } from './assistant.service';
import { VectorStoreService } from './vector-store.service';
import {
  AssistantInstructionTemplateService,
  CaseContext,
} from './assistant-instruction-template.service';
import { Cron, CronExpression } from '@nestjs/schedule';

export interface AssistantCreationResult {
  success: boolean;
  assistantId?: string;
  vectorStoreId?: string;
  error?: string;
  retryable?: boolean;
}

export interface AssistantHealthCheck {
  assistantId: string;
  caseId: string;
  status: 'healthy' | 'unhealthy' | 'missing' | 'error';
  lastChecked: Date;
  issues?: string[];
  metrics?: {
    responseTime?: number;
    vectorStoreStatus?: string;
    documentCount?: number;
  };
}

@Injectable()
export class AssistantLifecycleService {
  private readonly logger = new Logger(AssistantLifecycleService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly assistantService: AssistantService,
    private readonly vectorStoreService: VectorStoreService,
    private readonly instructionTemplateService: AssistantInstructionTemplateService,
  ) {}

  /**
   * Create assistant and vector store when case is created
   */
  async createAssistantForCase(
    caseId: string,
  ): Promise<AssistantCreationResult> {
    try {
      this.logger.log(`Creating assistant for case: ${caseId}`);

      // Get case details
      const caseData = await this.prisma.case.findUnique({
        where: { id: caseId },
        select: {
          id: true,
          title: true,
          type: true,
          description: true,
          legalIssues: true,
          parties: true,
          advocates: true,
          currentStage: true,
          isUrgent: true,
          confidentialityLevel: true,
          caseNumber: true,
        },
      });

      if (!caseData) {
        return {
          success: false,
          error: 'Case not found',
          retryable: false,
        };
      }

      // Generate assistant instructions
      const caseContext: CaseContext = {
        id: caseData.id,
        title: caseData.title,
        type: caseData.type,
        description: caseData.description || undefined,
        legalIssues: Array.isArray(caseData.legalIssues)
          ? (caseData.legalIssues as string[])
          : [],
        parties: caseData.parties as any,
        advocates: Array.isArray(caseData.advocates)
          ? (caseData.advocates as any[])
          : [],
        currentStage: caseData.currentStage || undefined,
        isUrgent: caseData.isUrgent || false,
        confidentialityLevel: caseData.confidentialityLevel || undefined,
      };

      const instructions =
        this.instructionTemplateService.generateInstructions(caseContext);
      const instructionText =
        this.instructionTemplateService.formatForOpenAI(instructions);

      // Create vector store first
      const vectorStoreName =
        this.instructionTemplateService.generateVectorStoreName(caseContext);
      const vectorStore = await this.vectorStoreService.createVectorStore({
        caseId,
        name: vectorStoreName,
      });

      // Create assistant
      const assistant = await this.assistantService.createAssistant({
        caseId: caseData.id,
        caseTitle: caseData.title,
        caseType: caseData.type,
        caseDescription: caseData.description || undefined,
        vectorStoreId: vectorStore.id,
        customInstructions: instructionText,
      });

      // Update case with assistant and vector store IDs
      await this.prisma.case.update({
        where: { id: caseId },
        data: {
          assistantId: assistant.id,
          vectorStoreId: vectorStore.id,
        },
      });

      this.logger.log(
        `Successfully created assistant ${assistant.id} for case ${caseId}`,
      );

      return {
        success: true,
        assistantId: assistant.id,
        vectorStoreId: vectorStore.id,
      };
    } catch (error) {
      this.logger.error(
        `Failed to create assistant for case ${caseId}: ${error.message}`,
        error.stack,
      );

      return {
        success: false,
        error: error.message,
        retryable: this.isRetryableError(error),
      };
    }
  }

  /**
   * Update assistant instructions when case details change
   */
  async updateAssistantForCaseChanges(
    caseId: string,
    changeDescription: string,
  ): Promise<boolean> {
    try {
      this.logger.log(`Updating assistant for case changes: ${caseId}`);

      // Get current case data
      const caseData = await this.prisma.case.findUnique({
        where: { id: caseId },
        select: {
          id: true,
          title: true,
          type: true,
          description: true,
          legalIssues: true,
          parties: true,
          advocates: true,
          currentStage: true,
          isUrgent: true,
          confidentialityLevel: true,
          assistantId: true,
        },
      });

      if (!caseData || !caseData.assistantId) {
        this.logger.warn(`Case ${caseId} has no assistant to update`);
        return false;
      }

      // Generate updated instructions
      const caseContext: CaseContext = {
        id: caseData.id,
        title: caseData.title,
        type: caseData.type,
        description: caseData.description || undefined,
        legalIssues: Array.isArray(caseData.legalIssues)
          ? (caseData.legalIssues as string[])
          : [],
        parties: caseData.parties as any,
        advocates: Array.isArray(caseData.advocates)
          ? (caseData.advocates as any[])
          : [],
        currentStage: caseData.currentStage || undefined,
        isUrgent: caseData.isUrgent || false,
        confidentialityLevel: caseData.confidentialityLevel || undefined,
      };

      const updatedInstructions =
        this.instructionTemplateService.generateUpdateInstructions(
          caseContext,
          changeDescription,
        );

      // Update assistant
      await this.assistantService.updateAssistant(caseData.assistantId, {
        instructions: updatedInstructions,
      });

      this.logger.log(
        `Successfully updated assistant ${caseData.assistantId} for case ${caseId}`,
      );
      return true;
    } catch (error) {
      this.logger.error(
        `Failed to update assistant for case ${caseId}: ${error.message}`,
        error.stack,
      );
      return false;
    }
  }

  /**
   * Archive or delete assistant when case is archived/deleted
   */
  async archiveAssistantForCase(
    caseId: string,
    deleteAssistant = false,
  ): Promise<boolean> {
    try {
      this.logger.log(
        `${deleteAssistant ? 'Deleting' : 'Archiving'} assistant for case: ${caseId}`,
      );

      const caseData = await this.prisma.case.findUnique({
        where: { id: caseId },
        select: {
          assistantId: true,
          vectorStoreId: true,
        },
      });

      if (!caseData) {
        this.logger.warn(`Case ${caseId} not found for assistant cleanup`);
        return false;
      }

      let cleanupSuccess = true;

      // Delete/archive vector store if exists
      if (caseData.vectorStoreId) {
        try {
          await this.vectorStoreService.deleteVectorStore(
            caseData.vectorStoreId,
          );
          this.logger.log(
            `Deleted vector store ${caseData.vectorStoreId} for case ${caseId}`,
          );
        } catch (error) {
          this.logger.warn(`Failed to delete vector store: ${error.message}`);
          cleanupSuccess = false;
        }
      }

      // Delete/archive assistant if exists
      if (caseData.assistantId) {
        try {
          if (deleteAssistant) {
            await this.assistantService.deleteAssistant(caseData.assistantId);
            this.logger.log(
              `Deleted assistant ${caseData.assistantId} for case ${caseId}`,
            );
          } else {
            // For archiving, we could update assistant to inactive state
            // For now, we'll delete it since OpenAI doesn't have archive concept
            await this.assistantService.deleteAssistant(caseData.assistantId);
            this.logger.log(
              `Archived (deleted) assistant ${caseData.assistantId} for case ${caseId}`,
            );
          }
        } catch (error) {
          this.logger.warn(`Failed to delete assistant: ${error.message}`);
          cleanupSuccess = false;
        }
      }

      // Clear assistant and vector store IDs from case record
      if (caseData.assistantId || caseData.vectorStoreId) {
        await this.prisma.case.update({
          where: { id: caseId },
          data: {
            assistantId: null,
            vectorStoreId: null,
          },
        });
      }

      return cleanupSuccess;
    } catch (error) {
      this.logger.error(
        `Failed to archive assistant for case ${caseId}: ${error.message}`,
        error.stack,
      );
      return false;
    }
  }

  /**
   * Retry failed assistant creation
   */
  async retryAssistantCreation(
    caseId: string,
  ): Promise<AssistantCreationResult> {
    this.logger.log(`Retrying assistant creation for case: ${caseId}`);
    return this.createAssistantForCase(caseId);
  }

  /**
   * Health check for a specific assistant
   */
  async checkAssistantHealth(caseId: string): Promise<AssistantHealthCheck> {
    const startTime = Date.now();

    try {
      const caseData = await this.prisma.case.findUnique({
        where: { id: caseId },
        select: {
          assistantId: true,
          vectorStoreId: true,
          _count: {
            select: {
              documents: true,
            },
          },
        },
      });

      if (!caseData || !caseData.assistantId) {
        return {
          assistantId: 'none',
          caseId,
          status: 'missing',
          lastChecked: new Date(),
          issues: ['Assistant not created for this case'],
        };
      }

      const issues: string[] = [];
      let status: 'healthy' | 'unhealthy' | 'missing' | 'error' = 'healthy';

      // Check assistant exists and is accessible
      try {
        const assistant = await this.assistantService.getAssistant(
          caseData.assistantId,
        );
        if (!assistant) {
          issues.push('Assistant not found in OpenAI');
          status = 'missing';
        }
      } catch (error) {
        issues.push(`Assistant API error: ${error.message}`);
        status = 'error';
      }

      // Check vector store if exists
      let vectorStoreStatus = 'none';
      if (caseData.vectorStoreId) {
        try {
          const vectorStore = await this.vectorStoreService.getVectorStore(
            caseData.vectorStoreId,
          );
          vectorStoreStatus = vectorStore ? 'healthy' : 'missing';
          if (!vectorStore) {
            issues.push('Vector store not found');
            status = status === 'healthy' ? 'unhealthy' : status;
          }
        } catch (error) {
          vectorStoreStatus = 'error';
          issues.push(`Vector store error: ${error.message}`);
          status = 'error';
        }
      }

      const responseTime = Date.now() - startTime;

      return {
        assistantId: caseData.assistantId,
        caseId,
        status: issues.length === 0 ? 'healthy' : status,
        lastChecked: new Date(),
        issues: issues.length > 0 ? issues : undefined,
        metrics: {
          responseTime,
          vectorStoreStatus,
          documentCount: caseData._count.documents,
        },
      };
    } catch (error) {
      return {
        assistantId: 'error',
        caseId,
        status: 'error',
        lastChecked: new Date(),
        issues: [`Health check failed: ${error.message}`],
        metrics: {
          responseTime: Date.now() - startTime,
        },
      };
    }
  }

  /**
   * Bulk health check for all assistants
   */
  async performBulkHealthCheck(): Promise<AssistantHealthCheck[]> {
    this.logger.log('Starting bulk assistant health check');

    try {
      // Get all cases with assistants
      const cases = await this.prisma.case.findMany({
        where: {
          assistantId: {
            not: null,
          },
        },
        select: {
          id: true,
          assistantId: true,
        },
      });

      const healthChecks = await Promise.all(
        cases.map((caseData) => this.checkAssistantHealth(caseData.id)),
      );

      const healthSummary = {
        total: healthChecks.length,
        healthy: healthChecks.filter((check) => check.status === 'healthy')
          .length,
        unhealthy: healthChecks.filter((check) => check.status === 'unhealthy')
          .length,
        missing: healthChecks.filter((check) => check.status === 'missing')
          .length,
        error: healthChecks.filter((check) => check.status === 'error').length,
      };

      this.logger.log('Bulk health check completed', healthSummary);

      return healthChecks;
    } catch (error) {
      this.logger.error(
        `Bulk health check failed: ${error.message}`,
        error.stack,
      );
      return [];
    }
  }

  /**
   * Automated health check cron job (runs every 6 hours)
   */
  @Cron(CronExpression.EVERY_6_HOURS)
  async automatedHealthCheck(): Promise<void> {
    this.logger.log('Running automated assistant health check');

    try {
      const healthChecks = await this.performBulkHealthCheck();

      // Log unhealthy assistants
      const unhealthyChecks = healthChecks.filter(
        (check) => check.status !== 'healthy',
      );

      if (unhealthyChecks.length > 0) {
        this.logger.warn(
          `Found ${unhealthyChecks.length} unhealthy assistants`,
          unhealthyChecks.map((check) => ({
            caseId: check.caseId,
            assistantId: check.assistantId,
            status: check.status,
            issues: check.issues,
          })),
        );

        // Could implement auto-healing logic here
        // For now, just log the issues
      }
    } catch (error) {
      this.logger.error(
        `Automated health check failed: ${error.message}`,
        error.stack,
      );
    }
  }

  /**
   * Trigger comprehensive cleanup via queue
   * Note: The actual cleanup is now handled by AssistantCleanupQueueService
   */
  @Cron(CronExpression.EVERY_DAY_AT_3AM)
  async triggerCleanupJobs(): Promise<void> {
    this.logger.log('Triggering assistant cleanup via queue service');

    try {
      // The queue service will handle the actual cleanup scheduling
      this.logger.log(
        'Cleanup jobs will be handled by AssistantCleanupQueueService at 2 AM',
      );
    } catch (error) {
      this.logger.error(
        `Failed to trigger cleanup jobs: ${error.message}`,
        error.stack,
      );
    }
  }

  /**
   * Check if an error is retryable
   */
  private isRetryableError(error: any): boolean {
    const retryablePatterns = [
      'rate limit',
      'timeout',
      'network',
      'temporary',
      'service unavailable',
      '429',
      '502',
      '503',
      '504',
    ];

    const errorMessage = error.message?.toLowerCase() || '';
    return retryablePatterns.some((pattern) => errorMessage.includes(pattern));
  }

  /**
   * Get assistant lifecycle statistics
   */
  async getLifecycleStatistics(): Promise<{
    totalCases: number;
    casesWithAssistants: number;
    casesWithoutAssistants: number;
    casesWithVectorStores: number;
    averageDocumentsPerCase: number;
    recentlyCreated: number;
    recentlyUpdated: number;
  }> {
    try {
      const [
        totalCases,
        casesWithAssistants,
        casesWithVectorStores,
        avgDocsResult,
        recentlyCreated,
        recentlyUpdated,
      ] = await Promise.all([
        // Total cases
        this.prisma.case.count(),

        // Cases with assistants
        this.prisma.case.count({
          where: {
            assistantId: { not: null },
          },
        }),

        // Cases with vector stores
        this.prisma.case.count({
          where: {
            vectorStoreId: { not: null },
          },
        }),

        // Average documents per case - use relation count
        this.prisma.case
          .findMany({
            where: {
              assistantId: { not: null },
            },
            select: {
              _count: {
                select: {
                  documents: true,
                },
              },
            },
          })
          .then((cases) => {
            const totalDocs = cases.reduce(
              (sum, c) => sum + c._count.documents,
              0,
            );
            return cases.length > 0 ? totalDocs / cases.length : 0;
          }),

        // Recently created (last 7 days)
        this.prisma.case.count({
          where: {
            assistantId: { not: null },
            createdAt: {
              gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
            },
          },
        }),

        // Recently updated (last 24 hours)
        this.prisma.case.count({
          where: {
            assistantId: { not: null },
            updatedAt: {
              gte: new Date(Date.now() - 24 * 60 * 60 * 1000),
            },
          },
        }),
      ]);

      return {
        totalCases,
        casesWithAssistants,
        casesWithoutAssistants: totalCases - casesWithAssistants,
        casesWithVectorStores,
        averageDocumentsPerCase: avgDocsResult || 0,
        recentlyCreated,
        recentlyUpdated,
      };
    } catch (error) {
      this.logger.error(
        `Failed to get lifecycle statistics: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }
}
