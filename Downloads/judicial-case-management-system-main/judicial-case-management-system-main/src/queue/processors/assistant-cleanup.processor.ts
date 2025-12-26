import { Process, Processor } from '@nestjs/bull';
import { Injectable, Logger } from '@nestjs/common';
import { Job } from 'bull';
import { PrismaService } from '../../database/prisma.service';
import { AssistantService } from '../../case-chat/services/assistant.service';
import { VectorStoreService } from '../../case-chat/services/vector-store.service';
import { ThreadService } from '../../case-chat/services/thread.service';

interface CleanupJobData {
  type: 'orphaned_assistants' | 'old_threads' | 'vector_stores' | 'usage_data';
  maxAge?: number; // Days
  dryRun?: boolean;
}

interface CleanupResult {
  type: string;
  orphanedAssistants: number;
  orphanedVectorStores: number;
  oldThreads: number;
  oldUsageRecords: number;
  errors: string[];
  executionTime: number;
}

@Injectable()
@Processor('assistant-cleanup')
export class AssistantCleanupProcessor {
  private readonly logger = new Logger(AssistantCleanupProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly assistantService: AssistantService,
    private readonly vectorStoreService: VectorStoreService,
    private readonly threadService: ThreadService,
  ) {}

  @Process()
  async process(job: Job<CleanupJobData>): Promise<CleanupResult> {
    const startTime = Date.now();
    const { type, maxAge = 30, dryRun = false } = job.data;

    this.logger.log(
      `Starting ${type} cleanup job (maxAge: ${maxAge} days, dryRun: ${dryRun})`,
    );

    const result: CleanupResult = {
      type,
      orphanedAssistants: 0,
      orphanedVectorStores: 0,
      oldThreads: 0,
      oldUsageRecords: 0,
      errors: [],
      executionTime: 0,
    };

    try {
      switch (type) {
        case 'orphaned_assistants':
          await this.cleanupOrphanedAssistants(result, dryRun);
          break;
        case 'old_threads':
          await this.cleanupOldThreads(result, maxAge, dryRun);
          break;
        case 'vector_stores':
          await this.cleanupOrphanedVectorStores(result, dryRun);
          break;
        case 'usage_data':
          await this.cleanupOldUsageData(result, maxAge, dryRun);
          break;
        default:
          throw new Error(`Unknown cleanup type: ${type}`);
      }
    } catch (error) {
      this.logger.error(`Cleanup job failed: ${error.message}`, error.stack);
      result.errors.push(`Job failed: ${error.message}`);
    }

    result.executionTime = Date.now() - startTime;
    this.logger.log(
      `Cleanup job completed in ${result.executionTime}ms`,
      result,
    );

    return result;
  }

  /**
   * Clean up assistants that no longer have associated cases
   */
  private async cleanupOrphanedAssistants(
    result: CleanupResult,
    dryRun: boolean,
  ): Promise<void> {
    try {
      this.logger.log('Scanning for orphaned assistants...');

      // Find cases with assistantIds that don't exist in OpenAI
      const casesWithAssistants = await this.prisma.case.findMany({
        where: {
          assistantId: { not: null },
        },
        select: {
          id: true,
          caseNumber: true,
          assistantId: true,
          isArchived: true,
        },
      });

      const orphanedAssistantIds: string[] = [];

      for (const caseData of casesWithAssistants) {
        if (!caseData.assistantId) continue;

        try {
          // Check if assistant exists in OpenAI
          const assistant = await this.assistantService.getAssistant(
            caseData.assistantId,
          );

          if (!assistant) {
            this.logger.warn(
              `Assistant ${caseData.assistantId} not found for case ${caseData.caseNumber}`,
            );
            orphanedAssistantIds.push(caseData.assistantId);
          }
        } catch (error) {
          if (
            error.message?.includes('404') ||
            error.message?.includes('Not found')
          ) {
            this.logger.warn(
              `Assistant ${caseData.assistantId} not found in OpenAI for case ${caseData.caseNumber}`,
            );
            orphanedAssistantIds.push(caseData.assistantId);
          } else {
            this.logger.warn(
              `Failed to check assistant ${caseData.assistantId}: ${error.message}`,
            );
          }
        }

        // Small delay to avoid rate limiting
        await new Promise((resolve) => setTimeout(resolve, 100));
      }

      result.orphanedAssistants = orphanedAssistantIds.length;

      if (orphanedAssistantIds.length > 0 && !dryRun) {
        this.logger.log(
          `Cleaning ${orphanedAssistantIds.length} orphaned assistant references`,
        );

        // Clear assistantId from cases that have orphaned assistants
        await this.prisma.case.updateMany({
          where: {
            assistantId: { in: orphanedAssistantIds },
          },
          data: {
            assistantId: null,
          },
        });

        this.logger.log('Cleared orphaned assistant references from database');
      }
    } catch (error) {
      result.errors.push(`Orphaned assistant cleanup failed: ${error.message}`);
      this.logger.error('Orphaned assistant cleanup error', error.stack);
    }
  }

  /**
   * Clean up old threads that haven't been active
   */
  private async cleanupOldThreads(
    result: CleanupResult,
    maxAgedays: number,
    dryRun: boolean,
  ): Promise<void> {
    try {
      this.logger.log(`Scanning for threads older than ${maxAgedays} days...`);

      const cutoffDate = new Date();
      cutoffDate.setDate(cutoffDate.getDate() - maxAgedays);

      // Find old inactive threads
      const oldThreads = await this.prisma.thread.findMany({
        where: {
          OR: [
            {
              lastActivityAt: {
                lt: cutoffDate,
              },
            },
            {
              lastActivityAt: undefined,
              createdAt: {
                lt: cutoffDate,
              },
            },
          ],
          isArchived: false,
        },
        select: {
          id: true,
          openaiThreadId: true,
          caseId: true,
          lastActivityAt: true,
          createdAt: true,
        },
      });

      result.oldThreads = oldThreads.length;

      if (oldThreads.length > 0 && !dryRun) {
        this.logger.log(`Archiving ${oldThreads.length} old threads`);

        for (const thread of oldThreads) {
          try {
            // Archive thread in OpenAI (delete it since OpenAI doesn't have archive)
            await this.threadService.deleteThread(thread.openaiThreadId);

            // Mark thread as archived in database
            await this.prisma.thread.update({
              where: { id: thread.id },
              data: {
                isArchived: true,
                status: 'ARCHIVED',
                updatedAt: new Date(),
              },
            });
          } catch (error) {
            this.logger.warn(
              `Failed to archive thread ${thread.id}: ${error.message}`,
            );
            result.errors.push(
              `Thread ${thread.id} archive failed: ${error.message}`,
            );
          }
        }
      }
    } catch (error) {
      result.errors.push(`Thread cleanup failed: ${error.message}`);
      this.logger.error('Thread cleanup error', error.stack);
    }
  }

  /**
   * Clean up vector stores that no longer have associated cases
   */
  private async cleanupOrphanedVectorStores(
    result: CleanupResult,
    dryRun: boolean,
  ): Promise<void> {
    try {
      this.logger.log('Scanning for orphaned vector stores...');

      // Find cases with vectorStoreIds that don't exist in OpenAI
      const casesWithVectorStores = await this.prisma.case.findMany({
        where: {
          vectorStoreId: { not: null },
        },
        select: {
          id: true,
          caseNumber: true,
          vectorStoreId: true,
          isArchived: true,
        },
      });

      const orphanedVectorStoreIds: string[] = [];

      for (const caseData of casesWithVectorStores) {
        if (!caseData.vectorStoreId) continue;

        try {
          // Check if vector store exists in OpenAI
          const vectorStore = await this.vectorStoreService.getVectorStore(
            caseData.vectorStoreId,
          );

          if (!vectorStore) {
            this.logger.warn(
              `Vector store ${caseData.vectorStoreId} not found for case ${caseData.caseNumber}`,
            );
            orphanedVectorStoreIds.push(caseData.vectorStoreId);
          }
        } catch (error) {
          if (
            error.message?.includes('404') ||
            error.message?.includes('Not found')
          ) {
            this.logger.warn(
              `Vector store ${caseData.vectorStoreId} not found in OpenAI for case ${caseData.caseNumber}`,
            );
            orphanedVectorStoreIds.push(caseData.vectorStoreId);
          } else {
            this.logger.warn(
              `Failed to check vector store ${caseData.vectorStoreId}: ${error.message}`,
            );
          }
        }

        // Small delay to avoid rate limiting
        await new Promise((resolve) => setTimeout(resolve, 100));
      }

      result.orphanedVectorStores = orphanedVectorStoreIds.length;

      if (orphanedVectorStoreIds.length > 0 && !dryRun) {
        this.logger.log(
          `Cleaning ${orphanedVectorStoreIds.length} orphaned vector store references`,
        );

        // Clear vectorStoreId from cases that have orphaned vector stores
        await this.prisma.case.updateMany({
          where: {
            vectorStoreId: { in: orphanedVectorStoreIds },
          },
          data: {
            vectorStoreId: null,
          },
        });

        this.logger.log(
          'Cleared orphaned vector store references from database',
        );
      }
    } catch (error) {
      result.errors.push(`Vector store cleanup failed: ${error.message}`);
      this.logger.error('Vector store cleanup error', error.stack);
    }
  }

  /**
   * Clean up old usage tracking data
   */
  private async cleanupOldUsageData(
    result: CleanupResult,
    maxAgeDays: number,
    dryRun: boolean,
  ): Promise<void> {
    try {
      this.logger.log(
        `Scanning for usage data older than ${maxAgeDays} days...`,
      );

      const cutoffDate = new Date();
      cutoffDate.setDate(cutoffDate.getDate() - maxAgeDays);

      // Count old usage records
      const oldUsageCount = await this.prisma.conversationUsage.count({
        where: {
          timestamp: {
            lt: cutoffDate,
          },
        },
      });

      result.oldUsageRecords = oldUsageCount;

      if (oldUsageCount > 0 && !dryRun) {
        this.logger.log(`Deleting ${oldUsageCount} old usage records`);

        // Delete old usage records
        let deletedCount = 0;

        while (deletedCount < oldUsageCount) {
          const deleteResult = await this.prisma.conversationUsage.deleteMany({
            where: {
              timestamp: {
                lt: cutoffDate,
              },
            },
            // Note: Prisma doesn't support LIMIT in deleteMany, so we rely on the where condition
          });

          if (deleteResult.count === 0) break;
          deletedCount += deleteResult.count;

          this.logger.debug(
            `Deleted ${deletedCount}/${oldUsageCount} usage records`,
          );

          // Small delay between batches
          await new Promise((resolve) => setTimeout(resolve, 100));
        }

        this.logger.log(`Deleted ${deletedCount} old usage records`);
      }
    } catch (error) {
      result.errors.push(`Usage data cleanup failed: ${error.message}`);
      this.logger.error('Usage data cleanup error', error.stack);
    }
  }

  /**
   * Get cleanup statistics
   */
  async getCleanupStats(): Promise<{
    casesWithAssistants: number;
    casesWithVectorStores: number;
    activeThreads: number;
    archivedThreads: number;
    usageRecordsLastWeek: number;
    usageRecordsLastMonth: number;
    usageRecordsTotal: number;
  }> {
    const [
      casesWithAssistants,
      casesWithVectorStores,
      activeThreads,
      archivedThreads,
      usageRecordsLastWeek,
      usageRecordsLastMonth,
      usageRecordsTotal,
    ] = await Promise.all([
      this.prisma.case.count({
        where: { assistantId: { not: null } },
      }),
      this.prisma.case.count({
        where: { vectorStoreId: { not: null } },
      }),
      this.prisma.thread.count({
        where: { isArchived: false },
      }),
      this.prisma.thread.count({
        where: { isArchived: true },
      }),
      this.prisma.conversationUsage.count({
        where: {
          timestamp: {
            gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
          },
        },
      }),
      this.prisma.conversationUsage.count({
        where: {
          timestamp: {
            gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
          },
        },
      }),
      this.prisma.conversationUsage.count(),
    ]);

    return {
      casesWithAssistants,
      casesWithVectorStores,
      activeThreads,
      archivedThreads,
      usageRecordsLastWeek,
      usageRecordsLastMonth,
      usageRecordsTotal,
    };
  }
}
