import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  Inject,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { AuditLogService } from '../common/filters/audit-log.service';
import { WINSTON_MODULE_PROVIDER } from 'nest-winston';
import { Logger } from 'winston';
import { CaseStatus, CaseType, UserRole, Prisma } from '@prisma/client';
import { AssistantLifecycleService } from '../case-chat/services/assistant-lifecycle.service';

export interface UpdateCaseData {
  // Basic Case Info
  title?: string;
  category?: string;
  subject?: string;
  description?: string;
  summary?: string;
  facts?: string;
  legalIssues?: any[];

  // Legal Parties Updates
  parties?: {
    plaintiffs?: Array<{
      name: string;
      address?: string;
      nationalId?: string;
      advocate?: string;
    }>;
    defendants?: Array<{
      name: string;
      address?: string;
      nationalId?: string;
      advocate?: string;
    }>;
  };
  advocates?: Array<{
    name: string;
    firm?: string;
    lsn?: string;
    email?: string;
    phone?: string;
  }>;

  // Financial Updates
  filingFee?: number;
  claimAmount?: number;

  // Court Administration
  nextHearingDate?: Date;
  judgeId?: string;
  courtRoom?: string;
  courtStation?: string;
  registrarId?: string;

  // Classification Updates
  tags?: string[];
  keywords?: string[];
  isUrgent?: boolean;
  requiresSpecialHandling?: boolean;
  confidentialityLevel?: string;
}

export interface CaseSearchFilters {
  status?: CaseStatus;
  type?: CaseType;
  priority?: string;
  judgeId?: string;
  courtStation?: string;
  isUrgent?: boolean;
  confidentialityLevel?: string;
  fromFilingDate?: Date;
  toFilingDate?: Date;
  fromRulingDeadline?: Date;
  toRulingDeadline?: Date;
  search?: string; // Search by case number, title, or parties
  tags?: string[];
  currentStage?: string;
}

export interface PaginationOptions {
  page?: number;
  limit?: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}

export interface CaseAssignmentData {
  judgeId: string;
  courtRoom?: string;
  assignmentReason?: string;
}

@Injectable()
export class CasesService {
  constructor(
    private readonly prismaService: PrismaService,
    private readonly auditLogService: AuditLogService,
    private readonly assistantLifecycleService: AssistantLifecycleService,
    @Inject(WINSTON_MODULE_PROVIDER) private readonly logger: Logger,
  ) {}

  async findAll(
    filters: CaseSearchFilters = {},
    pagination: PaginationOptions = {},
    userRole?: UserRole,
    userId?: string,
  ) {
    const {
      page = 1,
      limit = 20,
      sortBy = 'createdAt',
      sortOrder = 'desc',
    } = pagination;
    const skip = (page - 1) * limit;

    // Build where conditions
    const where: Prisma.CaseWhereInput = {};

    // User-based filtering - users can only see cases they created
    let roleBasedFilter: Prisma.CaseWhereInput | undefined;

    if (userId) {
      // All users can only see cases they created
      roleBasedFilter = {
        createdBy: userId,
      };
    }

    if (filters.status) {
      where.status = filters.status;
    }

    if (filters.type) {
      where.type = filters.type;
    }

    if (filters.priority) {
      where.priority = filters.priority;
    }

    if (filters.judgeId) {
      where.judgeId = filters.judgeId;
    }

    if (filters.courtStation) {
      where.courtStation = {
        contains: filters.courtStation,
      };
    }

    if (filters.isUrgent !== undefined) {
      where.isUrgent = filters.isUrgent;
    }

    if (filters.confidentialityLevel) {
      where.confidentialityLevel = filters.confidentialityLevel;
    }

    if (filters.currentStage) {
      where.currentStage = {
        contains: filters.currentStage,
      };
    }

    // Date range filters
    if (filters.fromFilingDate || filters.toFilingDate) {
      where.filingDate = {};
      if (filters.fromFilingDate) {
        where.filingDate.gte = filters.fromFilingDate;
      }
      if (filters.toFilingDate) {
        where.filingDate.lte = filters.toFilingDate;
      }
    }

    if (filters.fromRulingDeadline || filters.toRulingDeadline) {
      where.rulingDeadline = {};
      if (filters.fromRulingDeadline) {
        where.rulingDeadline.gte = filters.fromRulingDeadline;
      }
      if (filters.toRulingDeadline) {
        where.rulingDeadline.lte = filters.toRulingDeadline;
      }
    }

    // Search functionality
    if (filters.search) {
      where.OR = [
        {
          caseNumber: {
            contains: filters.search,
          },
        },
        {
          title: {
            contains: filters.search,
          },
        },
        {
          description: {
            contains: filters.search,
          },
        },
        {
          subject: {
            contains: filters.search,
          },
        },
      ];
    }

    // Tags filter (using array_contains for JSON field)
    if (filters.tags && filters.tags.length > 0) {
      where.AND = filters.tags.map((tag) => ({
        tags: {
          array_contains: tag,
        },
      }));
    }

    // Combine role-based filter with other filters
    let finalWhere: Prisma.CaseWhereInput;
    if (roleBasedFilter) {
      // Combine role-based filter with other filters using AND
      finalWhere = {
        AND: [roleBasedFilter, where],
      };
    } else {
      finalWhere = where;
    }

    // Build orderBy
    const orderBy: Prisma.CaseOrderByWithRelationInput = {};
    if (sortBy === 'filingDate') {
      orderBy.filingDate = sortOrder;
    } else if (sortBy === 'rulingDeadline') {
      orderBy.rulingDeadline = sortOrder;
    } else if (sortBy === 'nextHearingDate') {
      orderBy.nextHearingDate = sortOrder;
    } else if (sortBy === 'priority') {
      orderBy.priority = sortOrder;
    } else {
      orderBy.createdAt = sortOrder;
    }

    try {
      const [cases, total] = await Promise.all([
        this.prismaService.case.findMany({
          where: finalWhere,
          include: {
            judge: {
              select: {
                id: true,
                fullName: true,
                title: true,
                email: true,
              },
            },
            creator: {
              select: {
                id: true,
                fullName: true,
              },
            },
            _count: {
              select: {
                documents: true,
                hearings: true,
                activities: true,
              },
            },
          },
          orderBy,
          skip,
          take: limit,
        }),
        this.prismaService.case.count({ where: finalWhere }),
      ]);

      return {
        cases,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
        },
      };
    } catch (error) {
      this.logger.error('Error fetching cases', {
        filters,
        pagination,
        error: error.message,
      });
      throw error;
    }
  }

  async findOne(id: string, userRole?: UserRole, userId?: string) {
    try {
      const caseData = await this.prismaService.case.findUnique({
        where: { id },
        include: {
          judge: {
            select: {
              id: true,
              fullName: true,
              title: true,
              email: true,
              department: true,
            },
          },
          creator: {
            select: {
              id: true,
              fullName: true,
              email: true,
            },
          },
          documents: {
            select: {
              id: true,
              filename: true,
              originalName: true,
              documentType: true,
              processingStatus: true,
              uploadedAt: true,
              size: true,
            },
            orderBy: {
              uploadedAt: 'desc',
            },
          },
          hearings: {
            select: {
              id: true,
              scheduledDateTime: true,
              status: true,
              hearingType: true,
              courtroom: true,
              purpose: true,
            },
            orderBy: {
              scheduledDateTime: 'desc',
            },
          },
          activities: {
            select: {
              id: true,
              action: true,
              description: true,
              createdAt: true,
              user: {
                select: {
                  fullName: true,
                },
              },
            },
            orderBy: {
              createdAt: 'desc',
            },
            take: 10, // Limit activities to last 10
          },
          judgment: {
            select: {
              id: true,
              title: true,
              status: true,
              judgmentType: true,
              deliveredAt: true,
            },
          },
        },
      });

      if (!caseData) {
        throw new NotFoundException('Case not found');
      }

      // Authorization check - ensure user has access to this case
      if (userId && userRole) {
        // Users can only access cases they created
        const hasAccess = caseData.createdBy === userId;

        if (!hasAccess) {
          this.logger.warn('Unauthorized case access attempt', {
            caseId: id,
            userId,
            userRole,
            createdBy: caseData.createdBy,
          });
          throw new ForbiddenException('You do not have access to this case');
        }
      }

      // Add derived fields
      const now = new Date();
      const daysUntilDeadline = Math.ceil(
        (caseData.rulingDeadline.getTime() - now.getTime()) /
          (1000 * 60 * 60 * 24),
      );
      const isOverdue = daysUntilDeadline < 0;

      return {
        ...caseData,
        daysUntilDeadline,
        isOverdue,
        // Ensure JSON fields are properly typed for the response
        legalIssues: caseData.legalIssues as any[],
        parties: caseData.parties as any,
        advocates: caseData.advocates as any,
        tags: caseData.tags as string[],
        keywords: caseData.keywords as string[],
        // Convert Decimal fields to numbers
        filingFee: caseData.filingFee ? Number(caseData.filingFee) : null,
        claimAmount: caseData.claimAmount ? Number(caseData.claimAmount) : null,
      };
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof ForbiddenException
      ) {
        throw error;
      }
      this.logger.error('Error fetching case', {
        caseId: id,
        error: error.message,
      });
      throw error;
    }
  }

  async update(id: string, updateData: UpdateCaseData, updatedById: string) {
    try {
      // Verify case exists
      const existingCase = await this.prismaService.case.findUnique({
        where: { id },
        select: { id: true, caseNumber: true, judgeId: true, status: true },
      });

      if (!existingCase) {
        throw new NotFoundException('Case not found');
      }

      // Validate judge if being assigned
      if (updateData.judgeId) {
        const judge = await this.prismaService.user.findFirst({
          where: {
            id: updateData.judgeId,
            role: UserRole.JUDGE,
            status: 'ACTIVE',
          },
        });

        if (!judge) {
          throw new BadRequestException('Invalid or inactive judge selected');
        }
      }

      // Prepare update data
      const dataToUpdate: Prisma.CaseUpdateInput = {
        ...updateData,
        updatedBy: updatedById,
        lastActivityDate: new Date(),
      };

      // Judge assignment is administrative only

      const updatedCase = await this.prismaService.case.update({
        where: { id },
        data: dataToUpdate,
        include: {
          judge: {
            select: {
              id: true,
              fullName: true,
              title: true,
            },
          },
          creator: {
            select: {
              id: true,
              fullName: true,
            },
          },
        },
      });

      // Log the case update activity
      this.auditLogService.logUserAction(updatedById, 'UPDATE', 'case', id, {
        caseNumber: existingCase.caseNumber,
        updatedFields: Object.keys(updateData),
        judgeChanged: updateData.judgeId !== undefined,
      });

      this.logger.info('Case updated successfully', {
        caseId: id,
        caseNumber: existingCase.caseNumber,
        updatedFields: Object.keys(updateData),
        updatedBy: updatedById,
      });

      // Update assistant instructions if significant changes occurred
      const significantFields = [
        'title',
        'description',
        'legalIssues',
        'parties',
        'advocates',
        'currentStage',
        'isUrgent',
        'confidentialityLevel',
      ];
      const hasSignificantChanges = Object.keys(updateData).some((field) =>
        significantFields.includes(field),
      );

      if (hasSignificantChanges) {
        try {
          const changeDescription = `Case updated: ${Object.keys(updateData).join(', ')} modified by user ${updatedById}`;
          await this.assistantLifecycleService.updateAssistantForCaseChanges(
            id,
            changeDescription,
          );
          this.logger.info(
            `Assistant updated for case ${id} due to significant changes`,
          );
        } catch (assistantError) {
          this.logger.warn(
            `Failed to update assistant for case ${id}: ${assistantError.message}`,
          );
          // Don't fail the case update if assistant update fails
        }
      }

      return updatedCase;
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof BadRequestException
      ) {
        throw error;
      }
      this.logger.error('Case update error', {
        caseId: id,
        error: error.message,
        updatedBy: updatedById,
      });
      throw error;
    }
  }

  async assignJudge(
    id: string,
    assignmentData: CaseAssignmentData,
    assignedById: string,
  ) {
    try {
      // Verify case exists
      const caseData = await this.prismaService.case.findUnique({
        where: { id },
        select: {
          id: true,
          caseNumber: true,
          judgeId: true,
          status: true,
        },
      });

      if (!caseData) {
        throw new NotFoundException('Case not found');
      }

      // Verify judge exists and is active
      const judge = await this.prismaService.user.findFirst({
        where: {
          id: assignmentData.judgeId,
          role: UserRole.JUDGE,
          status: 'ACTIVE',
        },
      });

      if (!judge) {
        throw new BadRequestException('Invalid or inactive judge selected');
      }

      // Check if case is already assigned to the same judge
      if (caseData.judgeId === assignmentData.judgeId) {
        throw new BadRequestException('Case is already assigned to this judge');
      }

      const updatedCase = await this.prismaService.case.update({
        where: { id },
        data: {
          judgeId: assignmentData.judgeId,
          courtRoom: assignmentData.courtRoom,
          lastActivityDate: new Date(),
          updatedBy: assignedById,
        },
        include: {
          judge: {
            select: {
              id: true,
              fullName: true,
              title: true,
              email: true,
            },
          },
        },
      });

      // Log the assignment activity
      this.auditLogService.logUserAction(
        assignedById,
        'ASSIGN_JUDGE',
        'case',
        id,
        {
          caseNumber: caseData.caseNumber,
          judgeId: assignmentData.judgeId,
          judgeName: judge.fullName,
          courtRoom: assignmentData.courtRoom,
          reason: assignmentData.assignmentReason,
        },
      );

      this.logger.info('Case assigned to judge', {
        caseId: id,
        caseNumber: caseData.caseNumber,
        judgeId: assignmentData.judgeId,
        judgeName: judge.fullName,
        assignedBy: assignedById,
      });

      return updatedCase;
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof BadRequestException
      ) {
        throw error;
      }
      this.logger.error('Case assignment error', {
        caseId: id,
        judgeId: assignmentData.judgeId,
        error: error.message,
        assignedBy: assignedById,
      });
      throw error;
    }
  }

  async getCaseStats(judgeId?: string) {
    try {
      const whereClause: Prisma.CaseWhereInput = judgeId ? { judgeId } : {};

      const [
        totalCases,
        activeCases,
        overdueRulings,
        urgentCases,
        statusStats,
        typeStats,
        priorityStats,
        upcomingDeadlines,
      ] = await Promise.all([
        // Total cases count
        this.prismaService.case.count({ where: whereClause }),

        // Active cases (not closed or archived)
        this.prismaService.case.count({
          where: {
            ...whereClause,
            status: {
              notIn: [CaseStatus.CLOSED],
            },
            isArchived: false,
          },
        }),

        // Overdue rulings
        this.prismaService.case.count({
          where: {
            ...whereClause,
            rulingDeadline: {
              lt: new Date(),
            },
            status: {
              notIn: [
                CaseStatus.JUDGMENT_DELIVERED,
                CaseStatus.CLOSED,
                CaseStatus.SATISFIED,
                CaseStatus.EXECUTED,
              ],
            },
          },
        }),

        // Urgent cases
        this.prismaService.case.count({
          where: {
            ...whereClause,
            isUrgent: true,
            status: {
              notIn: [CaseStatus.CLOSED],
            },
          },
        }),

        // Status distribution
        this.prismaService.case.groupBy({
          by: ['status'],
          where: whereClause,
          _count: {
            status: true,
          },
        }),

        // Type distribution
        this.prismaService.case.groupBy({
          by: ['type'],
          where: whereClause,
          _count: {
            type: true,
          },
        }),

        // Priority distribution
        this.prismaService.case.groupBy({
          by: ['priority'],
          where: whereClause,
          _count: {
            priority: true,
          },
        }),

        // Cases with deadlines in next 7 days
        this.prismaService.case.count({
          where: {
            ...whereClause,
            rulingDeadline: {
              gte: new Date(),
              lte: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
            },
            status: {
              notIn: [
                CaseStatus.JUDGMENT_DELIVERED,
                CaseStatus.CLOSED,
                CaseStatus.SATISFIED,
                CaseStatus.EXECUTED,
              ],
            },
          },
        }),
      ]);

      const statusDistribution = statusStats.reduce(
        (acc, stat) => {
          acc[stat.status] = stat._count.status;
          return acc;
        },
        {} as Record<CaseStatus, number>,
      );

      const typeDistribution = typeStats.reduce(
        (acc, stat) => {
          acc[stat.type] = stat._count.type;
          return acc;
        },
        {} as Record<CaseType, number>,
      );

      const priorityDistribution = priorityStats.reduce(
        (acc, stat) => {
          acc[stat.priority] = stat._count.priority;
          return acc;
        },
        {} as Record<string, number>,
      );

      return {
        totalCases,
        activeCases,
        overdueRulings,
        urgentCases,
        upcomingDeadlines,
        statusDistribution,
        typeDistribution,
        priorityDistribution,
      };
    } catch (error) {
      this.logger.error('Error fetching case stats', {
        judgeId,
        error: error.message,
      });
      throw error;
    }
  }

  /**
   * Archive a case and clean up associated assistant
   */
  async archiveCase(id: string, archivedById: string): Promise<void> {
    try {
      // Verify case exists
      const existingCase = await this.prismaService.case.findUnique({
        where: { id },
        select: { id: true, caseNumber: true, isArchived: true },
      });

      if (!existingCase) {
        throw new NotFoundException('Case not found');
      }

      if (existingCase.isArchived) {
        throw new BadRequestException('Case is already archived');
      }

      // Archive the case
      await this.prismaService.case.update({
        where: { id },
        data: {
          isArchived: true,
          archivedAt: new Date(),
          archivedBy: archivedById,
          updatedBy: archivedById,
          lastActivityDate: new Date(),
        },
      });

      // Archive associated assistant
      try {
        await this.assistantLifecycleService.archiveAssistantForCase(id, false);
        this.logger.info(`Assistant archived for case ${id}`);
      } catch (assistantError) {
        this.logger.warn(
          `Failed to archive assistant for case ${id}: ${assistantError.message}`,
        );
        // Don't fail the archival if assistant cleanup fails
      }

      // Log the archival activity
      this.auditLogService.logUserAction(archivedById, 'ARCHIVE', 'case', id, {
        caseNumber: existingCase.caseNumber,
      });

      this.logger.info('Case archived successfully', {
        caseId: id,
        caseNumber: existingCase.caseNumber,
        archivedBy: archivedById,
      });
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof BadRequestException
      ) {
        throw error;
      }
      this.logger.error('Case archival error', {
        caseId: id,
        error: error.message,
        archivedBy: archivedById,
      });
      throw error;
    }
  }

  /**
   * Delete a case permanently and clean up associated assistant
   */
  async deleteCase(id: string, deletedById: string): Promise<void> {
    try {
      // Verify case exists
      const existingCase = await this.prismaService.case.findUnique({
        where: { id },
        select: {
          id: true,
          caseNumber: true,
          isArchived: true,
          _count: {
            select: {
              documents: true,
              hearings: true,
              activities: true,
            },
          },
        },
      });

      if (!existingCase) {
        throw new NotFoundException('Case not found');
      }

      // Check if case has associated data that should prevent deletion
      const hasAssociatedData =
        existingCase._count.documents > 0 ||
        existingCase._count.hearings > 0 ||
        existingCase._count.activities > 0;

      if (hasAssociatedData && !existingCase.isArchived) {
        throw new BadRequestException(
          'Cannot delete case with associated data. Archive the case instead.',
        );
      }

      // Delete associated assistant first
      try {
        await this.assistantLifecycleService.archiveAssistantForCase(id, true);
        this.logger.info(`Assistant deleted for case ${id}`);
      } catch (assistantError) {
        this.logger.warn(
          `Failed to delete assistant for case ${id}: ${assistantError.message}`,
        );
        // Continue with case deletion anyway
      }

      // Delete the case (this will cascade to related records if configured)
      await this.prismaService.case.delete({
        where: { id },
      });

      // Log the deletion activity (before the case is deleted)
      this.auditLogService.logUserAction(deletedById, 'DELETE', 'case', id, {
        caseNumber: existingCase.caseNumber,
        hadAssociatedData: hasAssociatedData,
      });

      this.logger.info('Case deleted successfully', {
        caseId: id,
        caseNumber: existingCase.caseNumber,
        deletedBy: deletedById,
      });
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof BadRequestException
      ) {
        throw error;
      }
      this.logger.error('Case deletion error', {
        caseId: id,
        error: error.message,
        deletedBy: deletedById,
      });
      throw error;
    }
  }

  /**
   * Restore an archived case and recreate assistant
   */
  async restoreCase(id: string, restoredById: string): Promise<void> {
    try {
      // Verify case exists and is archived
      const existingCase = await this.prismaService.case.findUnique({
        where: { id },
        select: { id: true, caseNumber: true, isArchived: true },
      });

      if (!existingCase) {
        throw new NotFoundException('Case not found');
      }

      if (!existingCase.isArchived) {
        throw new BadRequestException('Case is not archived');
      }

      // Restore the case
      await this.prismaService.case.update({
        where: { id },
        data: {
          isArchived: false,
          archivedAt: null,
          archivedBy: null,
          updatedBy: restoredById,
          lastActivityDate: new Date(),
        },
      });

      // Recreate assistant for the restored case
      try {
        await this.assistantLifecycleService.createAssistantForCase(id);
        this.logger.info(`Assistant recreated for restored case ${id}`);
      } catch (assistantError) {
        this.logger.warn(
          `Failed to recreate assistant for restored case ${id}: ${assistantError.message}`,
        );
        // Don't fail the restoration if assistant creation fails
      }

      // Log the restoration activity
      this.auditLogService.logUserAction(restoredById, 'RESTORE', 'case', id, {
        caseNumber: existingCase.caseNumber,
      });

      this.logger.info('Case restored successfully', {
        caseId: id,
        caseNumber: existingCase.caseNumber,
        restoredBy: restoredById,
      });
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof BadRequestException
      ) {
        throw error;
      }
      this.logger.error('Case restoration error', {
        caseId: id,
        error: error.message,
        restoredBy: restoredById,
      });
      throw error;
    }
  }

  /**
   * Bulk assign judge to multiple cases
   */
  async bulkAssignJudge(
    caseIds: string[],
    judgeId: string,
    assignedById: string,
    courtRoom?: string,
    assignmentReason?: string,
  ): Promise<{
    successCount: number;
    failureCount: number;
    totalCount: number;
    errors: Array<{ caseId: string; error: string }>;
    successfulCases: string[];
  }> {
    const totalCount = caseIds.length;
    let successCount = 0;
    let failureCount = 0;
    const errors: Array<{ caseId: string; error: string }> = [];
    const successfulCases: string[] = [];

    this.logger.info('Starting bulk judge assignment', {
      totalCount,
      judgeId,
    });

    // Verify judge exists first
    try {
      const judge = await this.prismaService.user.findFirst({
        where: {
          id: judgeId,
          role: UserRole.JUDGE,
          status: 'ACTIVE',
        },
      });

      if (!judge) {
        throw new BadRequestException('Invalid or inactive judge selected');
      }
    } catch (error) {
      // If judge is invalid, return error for all cases
      return {
        successCount: 0,
        failureCount: totalCount,
        totalCount,
        errors: caseIds.map((caseId) => ({
          caseId,
          error: 'Invalid or inactive judge selected',
        })),
        successfulCases: [],
      };
    }

    // Process each case
    for (const caseId of caseIds) {
      try {
        await this.assignJudge(
          caseId,
          {
            judgeId,
            courtRoom,
            assignmentReason,
          },
          assignedById,
        );
        successCount++;
        successfulCases.push(caseId);
      } catch (error) {
        failureCount++;
        errors.push({
          caseId,
          error: error.message || 'Unknown error occurred',
        });
        this.logger.warn(
          `Failed to assign judge to case ${caseId}: ${error.message}`,
        );
      }
    }

    this.logger.info('Bulk judge assignment completed', {
      successCount,
      totalCount,
      failureCount,
    });

    return {
      successCount,
      failureCount,
      totalCount,
      errors,
      successfulCases,
    };
  }

  /**
   * Bulk update status for multiple cases
   */
  async bulkUpdateStatus(
    caseIds: string[],
    status: CaseStatus,
    updatedById: string,
    reason?: string,
  ): Promise<{
    successCount: number;
    failureCount: number;
    totalCount: number;
    errors: Array<{ caseId: string; error: string }>;
    successfulCases: string[];
  }> {
    const totalCount = caseIds.length;
    let successCount = 0;
    let failureCount = 0;
    const errors: Array<{ caseId: string; error: string }> = [];
    const successfulCases: string[] = [];

    this.logger.info('Starting bulk status update', {
      totalCount,
      status,
    });

    // Process each case
    for (const caseId of caseIds) {
      try {
        await this.prismaService.case.update({
          where: { id: caseId },
          data: {
            status,
            updatedBy: updatedById,
            lastActivityDate: new Date(),
          },
        });
        successCount++;
        successfulCases.push(caseId);

        // Log the bulk status update
        this.auditLogService.logUserAction(
          updatedById,
          'BULK_STATUS_UPDATE',
          'case',
          caseId,
          {
            newStatus: status,
            reason,
            bulkOperation: true,
          },
        );
      } catch (error) {
        failureCount++;
        errors.push({
          caseId,
          error: error.message || 'Unknown error occurred',
        });
        this.logger.warn(
          `Failed to update status for case ${caseId}: ${error.message}`,
        );
      }
    }

    this.logger.info('Bulk status update completed', {
      successCount,
      totalCount,
      failureCount,
      status,
    });

    return {
      successCount,
      failureCount,
      totalCount,
      errors,
      successfulCases,
    };
  }

  /**
   * Bulk archive multiple cases
   */
  async bulkArchiveCases(
    caseIds: string[],
    archivedById: string,
    reason?: string,
  ): Promise<{
    successCount: number;
    failureCount: number;
    totalCount: number;
    errors: Array<{ caseId: string; error: string }>;
    successfulCases: string[];
  }> {
    const totalCount = caseIds.length;
    let successCount = 0;
    let failureCount = 0;
    const errors: Array<{ caseId: string; error: string }> = [];
    const successfulCases: string[] = [];

    this.logger.info('Starting bulk archive operation', {
      totalCount,
    });

    // Process each case
    for (const caseId of caseIds) {
      try {
        await this.archiveCase(caseId, archivedById);
        successCount++;
        successfulCases.push(caseId);

        // Log the bulk archive operation
        this.auditLogService.logUserAction(
          archivedById,
          'BULK_ARCHIVE',
          'case',
          caseId,
          {
            reason,
            bulkOperation: true,
          },
        );
      } catch (error) {
        failureCount++;
        errors.push({
          caseId,
          error: error.message || 'Unknown error occurred',
        });
        this.logger.warn(`Failed to archive case ${caseId}: ${error.message}`);
      }
    }

    this.logger.info('Bulk archive completed', {
      successCount,
      totalCount,
      failureCount,
    });

    return {
      successCount,
      failureCount,
      totalCount,
      errors,
      successfulCases,
    };
  }

  /**
   * Reconcile extraction status by counting actual completed documents
   * Fixes cases where the counter is out of sync with actual document status
   */
  async reconcileExtractionStatus(caseId: string): Promise<{
    updated: boolean;
    before: {
      extractionsCompleted: number;
      extractionsTotal: number;
      extractionStatus: string;
    };
    after: {
      extractionsCompleted: number;
      extractionsTotal: number;
      extractionStatus: string;
    };
  }> {
    this.logger.info('Reconciling extraction status', { caseId });

    // Get case with documents and extractions
    const caseWithDocs = await this.prismaService.case.findUnique({
      where: { id: caseId },
      include: {
        documents: {
          include: {
            caseExtractions: {
              orderBy: { extractedAt: 'desc' },
              take: 1,
            },
          },
        },
      },
    });

    if (!caseWithDocs) {
      throw new NotFoundException('Case not found');
    }

    // Store original values
    const before = {
      extractionsCompleted: caseWithDocs.extractionsCompleted,
      extractionsTotal: caseWithDocs.extractionsTotal,
      extractionStatus: caseWithDocs.extractionStatus,
    };

    // Count documents with completed extractions OR completed processing status
    const actualCompleted = caseWithDocs.documents.filter(
      (doc) =>
        (doc.caseExtractions.length > 0 &&
          doc.caseExtractions[0].extractionStatus === 'COMPLETED') ||
        doc.processingStatus === 'COMPLETED',
    ).length;

    const totalDocs = caseWithDocs.documents.length;

    // Determine if extraction is fully complete
    const isFullyComplete = actualCompleted === totalDocs && totalDocs > 0;
    const newExtractionStatus = isFullyComplete
      ? 'COMPLETED'
      : actualCompleted > 0
        ? 'IN_PROGRESS'
        : 'PENDING';

    // Check if update is needed
    const needsUpdate =
      actualCompleted !== caseWithDocs.extractionsCompleted ||
      totalDocs !== caseWithDocs.extractionsTotal ||
      newExtractionStatus !== caseWithDocs.extractionStatus;

    if (needsUpdate) {
      await this.prismaService.case.update({
        where: { id: caseId },
        data: {
          extractionsCompleted: actualCompleted,
          extractionsTotal: totalDocs,
          extractionStatus: newExtractionStatus,
        },
      });

      this.logger.info('Extraction status reconciled', {
        caseId,
        before,
        after: {
          extractionsCompleted: actualCompleted,
          extractionsTotal: totalDocs,
          extractionStatus: newExtractionStatus,
        },
      });

      return {
        updated: true,
        before,
        after: {
          extractionsCompleted: actualCompleted,
          extractionsTotal: totalDocs,
          extractionStatus: newExtractionStatus,
        },
      };
    }

    this.logger.info('Extraction status already in sync', { caseId });
    return {
      updated: false,
      before,
      after: before,
    };
  }
}
