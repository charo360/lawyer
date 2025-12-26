import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import {
  CaseStatus,
  CaseType,
  DocumentGenerationType,
  GenerationTriggerType,
} from '@prisma/client';
import {
  WorkflowStageDetection,
  TriggerEvaluation,
  WorkflowContext,
  WorkflowDeadline,
  TriggerCondition,
} from '../interfaces/document-generation.interface';

@Injectable()
export class WorkflowDetectionService {
  private readonly logger = new Logger(WorkflowDetectionService.name);

  constructor(private readonly prismaService: PrismaService) {}

  /**
   * Detect current workflow stage and suggest next actions
   * This is the core intelligence that understands Kenyan legal procedures
   */
  async detectWorkflowStage(caseId: string): Promise<WorkflowStageDetection> {
    this.logger.log(`Detecting workflow stage for case: ${caseId}`);

    const caseData = await this.getCaseWithDocuments(caseId);
    if (!caseData) {
      throw new Error(`Case ${caseId} not found`);
    }

    // Analyze case status and document timeline
    const currentStage = this.determineCurrentStage(caseData);
    const stageIndicators = this.analyzeStageIndicators(caseData);
    const nextStages = this.predictNextStages(currentStage, caseData);
    const requiredDocuments = this.getRequiredDocuments(
      currentStage.stage,
      caseData,
    );
    const deadlines = await this.calculateDeadlines(
      caseData,
      currentStage.stage,
    );
    const autoTriggers = await this.identifyAutoTriggers(
      caseData,
      currentStage.stage,
    );

    return {
      currentStage: currentStage.stage,
      confidence: currentStage.confidence,
      indicators: stageIndicators,
      nextPossibleStages: nextStages,
      documentsRequired: requiredDocuments,
      deadlines,
      autoTriggers,
    };
  }

  /**
   * Evaluate if workflow triggers should fire based on case context
   */
  async evaluateWorkflowTriggers(
    caseId: string,
    context: WorkflowContext,
  ): Promise<TriggerEvaluation[]> {
    this.logger.log(`Evaluating workflow triggers for case: ${caseId}`);

    // Get all active workflow triggers
    const triggers = await this.prismaService.workflowTrigger.findMany({
      where: { isActive: true },
      include: { template: true },
    });

    const caseData = await this.getCaseWithDocuments(caseId);
    const evaluations: TriggerEvaluation[] = [];

    for (const trigger of triggers) {
      const evaluation = await this.evaluateSingleTrigger(
        trigger,
        caseData,
        context,
      );
      evaluations.push(evaluation);
    }

    // Sort by confidence and priority
    return evaluations
      .filter((e) => e.shouldTrigger)
      .sort((a, b) => {
        if (a.priority !== b.priority) {
          const priorityOrder = { HIGH: 3, NORMAL: 2, LOW: 1 };
          return (
            (priorityOrder[b.priority as keyof typeof priorityOrder] || 0) -
            (priorityOrder[a.priority as keyof typeof priorityOrder] || 0)
          );
        }
        return b.confidence - a.confidence;
      });
  }

  /**
   * Determine current stage based on comprehensive case analysis
   * This reflects actual Kenyan court procedures
   */
  private determineCurrentStage(caseData: any): {
    stage: string;
    confidence: number;
  } {
    const status = caseData.status;
    const documents = caseData.documents;
    const activities = caseData.activities || [];

    // Primary stage determination based on case status
    let primaryStage = this.getStageFromStatus(status);
    let confidence = 0.8;

    // Refine stage based on document evidence
    const documentStage = this.getStageFromDocuments(documents);
    if (documentStage) {
      // If documents suggest a different stage, adjust
      if (this.isMoreAdvancedStage(documentStage, primaryStage)) {
        primaryStage = documentStage;
        confidence = 0.9;
      }
    }

    // Consider recent activities
    const recentActivity = this.analyzeRecentActivities(activities);
    if (
      recentActivity.stage &&
      this.isMoreAdvancedStage(recentActivity.stage, primaryStage)
    ) {
      primaryStage = recentActivity.stage;
      confidence = Math.min(0.95, confidence + 0.1);
    }

    // Special case handling for Kenyan procedures
    if (
      this.hasPrelimiinaryObjection(documents) &&
      primaryStage === 'DEFENCE'
    ) {
      primaryStage = 'PRELIMINARY_OBJECTIONS';
      confidence = 0.95;
    }

    return { stage: primaryStage, confidence };
  }

  /**
   * Map case status to workflow stage following Kenyan procedure
   */
  private getStageFromStatus(status: CaseStatus): string {
    const statusStageMap: Record<CaseStatus, string> = {
      // Filing phase
      [CaseStatus.DRAFT]: 'FILING',
      [CaseStatus.PLAINT_FILED]: 'FILING',

      // Service phase (Order 5 Civil Procedure Rules)
      [CaseStatus.AWAITING_SERVICE]: 'SERVICE',
      [CaseStatus.SERVED]: 'SERVICE',
      [CaseStatus.SERVICE_DISPUTED]: 'SERVICE',

      // Response phase (15-day period)
      [CaseStatus.AWAITING_RESPONSE]: 'DEFENCE',
      [CaseStatus.RESPONSE_OVERDUE]: 'DEFENCE',

      // Preliminary objections (Order 9 Rule 27)
      [CaseStatus.PRELIMINARY_OBJECTION_FILED]: 'PRELIMINARY_OBJECTIONS',
      [CaseStatus.OBJECTION_HEARING_SCHEDULED]: 'PRELIMINARY_OBJECTIONS',
      [CaseStatus.OBJECTION_UNDER_CONSIDERATION]: 'PRELIMINARY_OBJECTIONS',
      [CaseStatus.OBJECTION_UPHELD]: 'PRELIMINARY_OBJECTIONS',
      [CaseStatus.OBJECTION_DISMISSED]: 'PRELIMINARY_OBJECTIONS',

      // Defence and pleadings
      [CaseStatus.DEFENCE_FILED]: 'DEFENCE',
      [CaseStatus.REPLY_FILED]: 'DEFENCE',
      [CaseStatus.PLEADINGS_CLOSED]: 'PRE_TRIAL',

      // Pre-trial and case management
      [CaseStatus.PRE_TRIAL_CONFERENCE]: 'PRE_TRIAL',
      [CaseStatus.DIRECTIONS_ISSUED]: 'PRE_TRIAL',
      [CaseStatus.WITNESS_STATEMENTS_FILED]: 'EVIDENCE',

      // Trial proceedings
      [CaseStatus.HEARING_SCHEDULED]: 'EVIDENCE',
      [CaseStatus.HEARING_IN_PROGRESS]: 'EVIDENCE',
      [CaseStatus.SUBMISSIONS_FILED]: 'SUBMISSIONS',

      // Judgment phase (30-day rule)
      [CaseStatus.JUDGMENT_RESERVED]: 'JUDGMENT',
      [CaseStatus.JUDGMENT_DELIVERED]: 'POST_JUDGMENT',
      [CaseStatus.DECREE_EXTRACTED]: 'POST_JUDGMENT',

      // Appeal and post-judgment
      [CaseStatus.APPEALED]: 'APPEAL',
      [CaseStatus.APPEAL_PENDING]: 'APPEAL',
      [CaseStatus.APPEAL_DECIDED]: 'APPEAL',

      // Closure
      [CaseStatus.SATISFIED]: 'POST_JUDGMENT',
      [CaseStatus.EXECUTED]: 'POST_JUDGMENT',
      [CaseStatus.CLOSED]: 'POST_JUDGMENT',
      [CaseStatus.STRUCK_OUT]: 'POST_JUDGMENT',
      [CaseStatus.WITHDRAWN]: 'POST_JUDGMENT',
      [CaseStatus.SETTLED]: 'POST_JUDGMENT',
    };

    return statusStageMap[status] || 'UNKNOWN';
  }

  /**
   * Analyze documents to infer workflow stage
   * This considers what documents have been filed and when
   */
  private getStageFromDocuments(documents: any[]): string | null {
    if (!documents?.length) return null;

    // Sort documents by upload date
    const sortedDocs = documents.sort(
      (a, b) =>
        new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime(),
    );

    // Get most recent document
    const latestDoc = sortedDocs[0];
    const docType = latestDoc.documentType;

    // Stage inference from document types
    const docStageMap: Record<string, string> = {
      // Filing stage
      'PLAINT': 'FILING',
      'PLAINT_COPY_FOR_SERVICE': 'SERVICE',
      'AFFIDAVIT_OF_SERVICE': 'SERVICE',

      // Defence stage
      'STATEMENT_OF_DEFENCE': 'DEFENCE',
      'PRELIMINARY_OBJECTION': 'PRELIMINARY_OBJECTIONS',

      // Evidence stage
      'WITNESS_STATEMENT': 'EVIDENCE',
      'AFFIDAVIT': 'EVIDENCE',
      'DOCUMENTARY_EVIDENCE': 'EVIDENCE',
      'EXPERT_REPORT': 'EVIDENCE',

      // Submissions stage
      'SUBMISSIONS': 'SUBMISSIONS',

      // Judgment stage
      'RULING': 'JUDGMENT',
      'JUDGMENT': 'JUDGMENT',
      'DECREE': 'POST_JUDGMENT',
      'ORDER': 'JUDGMENT',
    };

    return docStageMap[docType] || null;
  }

  /**
   * Calculate deadlines based on Kenyan procedural rules
   */
  private async calculateDeadlines(
    caseData: any,
    currentStage: string,
  ): Promise<WorkflowDeadline[]> {
    const deadlines: WorkflowDeadline[] = [];
    const now = new Date();

    // Service deadline (after plaint filing)
    if (
      currentStage === 'FILING' &&
      caseData.status === CaseStatus.PLAINT_FILED
    ) {
      const filingDate = new Date(caseData.filingDate);
      const serviceDeadline = new Date(filingDate);
      serviceDeadline.setDate(serviceDeadline.getDate() + 60); // 60 days for service

      deadlines.push({
        type: 'SERVICE_DEADLINE',
        description: 'Service of plaint must be completed',
        dueDate: serviceDeadline,
        priority: serviceDeadline < now ? 'HIGH' : 'MEDIUM',
        documentTypes: [DocumentGenerationType.NOTICE],
        reminderDays: [7, 3, 1],
      });
    }

    // Defence deadline (15 days after service)
    if (
      currentStage === 'SERVICE' &&
      this.hasServiceDocument(caseData.documents)
    ) {
      const serviceDate = this.getServiceDate(caseData.documents);
      if (serviceDate) {
        const defenceDeadline = new Date(serviceDate);
        defenceDeadline.setDate(defenceDeadline.getDate() + 15);

        deadlines.push({
          type: 'DEFENCE_DEADLINE',
          description: 'Defence must be filed within 15 days of service',
          dueDate: defenceDeadline,
          priority: defenceDeadline < now ? 'HIGH' : 'MEDIUM',
          documentTypes: [DocumentGenerationType.ORDER_PROCEDURAL],
          reminderDays: [7, 3, 1],
        });
      }
    }

    // Judgment delivery deadline (30 days after reservation)
    if (
      currentStage === 'JUDGMENT' &&
      caseData.status === CaseStatus.JUDGMENT_RESERVED
    ) {
      const reservationDate = this.getJudgmentReservationDate(caseData);
      if (reservationDate) {
        const judgmentDeadline = new Date(reservationDate);
        judgmentDeadline.setDate(judgmentDeadline.getDate() + 30);

        deadlines.push({
          type: 'JUDGMENT_DEADLINE',
          description: 'Judgment must be delivered within 30 days',
          dueDate: judgmentDeadline,
          priority: 'HIGH',
          documentTypes: [
            DocumentGenerationType.JUDGMENT_CIVIL,
            DocumentGenerationType.JUDGMENT_CRIMINAL,
          ],
          reminderDays: [7, 3, 1],
        });
      }
    }

    return deadlines;
  }

  /**
   * Get required documents for current stage
   */
  private getRequiredDocuments(
    currentStage: string,
    caseData: any,
  ): DocumentGenerationType[] {
    const stageDocuments: Record<string, DocumentGenerationType[]> = {
      FILING: [],
      SERVICE: [DocumentGenerationType.NOTICE],
      DEFENCE: [DocumentGenerationType.ORDER_PROCEDURAL],
      PRELIMINARY_OBJECTIONS: [
        DocumentGenerationType.RULING_PRELIMINARY_OBJECTION,
      ],
      PRE_TRIAL: [DocumentGenerationType.ORDER_PROCEDURAL],
      EVIDENCE: [DocumentGenerationType.ORDER_PROCEDURAL],
      SUBMISSIONS: [DocumentGenerationType.ORDER_PROCEDURAL],
      JUDGMENT: this.getJudgmentDocumentType(caseData),
      POST_JUDGMENT: [
        DocumentGenerationType.DECREE,
        DocumentGenerationType.ORDER_FINAL,
      ],
      APPEAL: [DocumentGenerationType.ORDER_FINAL],
    };

    return stageDocuments[currentStage] || [];
  }

  /**
   * Get appropriate judgment document type based on case type
   */
  private getJudgmentDocumentType(caseData: any): DocumentGenerationType[] {
    const caseType = caseData.type;

    switch (caseType) {
      case CaseType.CRIMINAL:
        return [DocumentGenerationType.JUDGMENT_CRIMINAL];
      case CaseType.CIVIL:
      case CaseType.COMMERCIAL:
      case CaseType.FAMILY:
      case CaseType.LAND:
      case CaseType.SUCCESSION:
      case CaseType.EMPLOYMENT:
        return [DocumentGenerationType.JUDGMENT_CIVIL];
      default:
        return [DocumentGenerationType.JUDGMENT_CIVIL];
    }
  }

  /**
   * Evaluate a single workflow trigger
   */
  private async evaluateSingleTrigger(
    trigger: any,
    caseData: any,
    context: WorkflowContext,
  ): Promise<TriggerEvaluation> {
    const conditions: TriggerCondition[] = [];
    let shouldTrigger = true;
    let confidence = 0.8;
    const reasons: string[] = [];

    // Evaluate trigger conditions based on trigger configuration

    // Check case type filter
    if (trigger.caseTypes?.length > 0) {
      const caseTypeMatch = trigger.caseTypes.includes(caseData.type);
      conditions.push({
        condition: 'case_type_match',
        met: caseTypeMatch,
        value: caseData.type,
        expected: trigger.caseTypes,
        description: 'Case type must match trigger configuration',
      });

      if (!caseTypeMatch) {
        shouldTrigger = false;
        reasons.push('Case type does not match trigger criteria');
      }
    }

    // Check court level filter
    if (trigger.courtLevels?.length > 0) {
      const courtLevel = this.determineCourtLevel(caseData.caseNumber);
      const courtLevelMatch = trigger.courtLevels.includes(courtLevel);
      conditions.push({
        condition: 'court_level_match',
        met: courtLevelMatch,
        value: courtLevel,
        expected: trigger.courtLevels,
        description: 'Court level must match trigger configuration',
      });

      if (!courtLevelMatch) {
        shouldTrigger = false;
        reasons.push('Court level does not match trigger criteria');
      }
    }

    // Check case status filter
    if (trigger.caseStatuses?.length > 0) {
      const statusMatch = trigger.caseStatuses.includes(caseData.status);
      conditions.push({
        condition: 'case_status_match',
        met: statusMatch,
        value: caseData.status,
        expected: trigger.caseStatuses,
        description: 'Case status must match trigger configuration',
      });

      if (!statusMatch) {
        shouldTrigger = false;
        reasons.push('Case status does not match trigger criteria');
      }
    }

    // Evaluate trigger type specific conditions
    if (shouldTrigger) {
      const typeEvaluation = this.evaluateTriggerTypeConditions(
        trigger,
        caseData,
        context,
      );
      shouldTrigger = typeEvaluation.shouldTrigger;
      confidence = typeEvaluation.confidence;
      reasons.push(...typeEvaluation.reasons);
      conditions.push(...typeEvaluation.conditions);
    }

    return {
      triggerId: trigger.id,
      name: trigger.name,
      shouldTrigger,
      confidence,
      reasons,
      conditions,
      estimatedGenerationTime: this.estimateGenerationTime(
        trigger.targetDocumentType,
      ),
      priority: trigger.priority || 'NORMAL',
    };
  }

  /**
   * Evaluate conditions specific to trigger type
   */
  private evaluateTriggerTypeConditions(
    trigger: any,
    caseData: any,
    context: WorkflowContext,
  ): {
    shouldTrigger: boolean;
    confidence: number;
    reasons: string[];
    conditions: TriggerCondition[];
  } {
    const triggerType = trigger.triggerType;
    const conditions: TriggerCondition[] = [];
    const reasons: string[] = [];
    let shouldTrigger = true;
    let confidence = 0.8;

    switch (triggerType) {
      case GenerationTriggerType.DOCUMENT_UPLOAD:
        if (context.documentUploaded) {
          const docTypeMatch =
            trigger.documentTypes?.includes(
              context.documentUploaded.documentType,
            ) ?? true;
          conditions.push({
            condition: 'document_type_upload',
            met: docTypeMatch,
            value: context.documentUploaded.documentType,
            expected: trigger.documentTypes,
            description: 'Uploaded document type must match trigger criteria',
          });

          if (docTypeMatch) {
            reasons.push(
              `Document ${context.documentUploaded.documentType} uploaded`,
            );
            confidence = 0.9;
          } else {
            shouldTrigger = false;
            reasons.push(
              'Uploaded document type does not match trigger criteria',
            );
          }
        } else {
          shouldTrigger = false;
          reasons.push('No document upload context provided');
        }
        break;

      case GenerationTriggerType.STATUS_CHANGE:
        if (context.statusChanged) {
          const statusMatch =
            trigger.caseStatuses?.includes(context.statusChanged.toStatus) ??
            true;
          conditions.push({
            condition: 'status_change_match',
            met: statusMatch,
            value: context.statusChanged.toStatus,
            expected: trigger.caseStatuses,
            description: 'New status must match trigger criteria',
          });

          if (statusMatch) {
            reasons.push(`Status changed to ${context.statusChanged.toStatus}`);
            confidence = 0.95;
          } else {
            shouldTrigger = false;
            reasons.push('Status change does not match trigger criteria');
          }
        } else {
          shouldTrigger = false;
          reasons.push('No status change context provided');
        }
        break;

      case GenerationTriggerType.DEADLINE_APPROACHING:
        if (context.deadlineApproaching) {
          const daysRemaining = context.deadlineApproaching.daysRemaining;
          const triggerDays = trigger.deadlineDays || 7;
          const deadlineMatch = daysRemaining <= triggerDays;

          conditions.push({
            condition: 'deadline_approaching',
            met: deadlineMatch,
            value: daysRemaining,
            expected: triggerDays,
            description: 'Deadline must be within trigger threshold',
          });

          if (deadlineMatch) {
            reasons.push(
              `Deadline approaching: ${daysRemaining} days remaining`,
            );
            confidence = 0.9;
          } else {
            shouldTrigger = false;
            reasons.push('Deadline not within trigger threshold');
          }
        } else {
          shouldTrigger = false;
          reasons.push('No deadline context provided');
        }
        break;

      case GenerationTriggerType.STAGE_COMPLETION:
        if (context.stageCompleted) {
          const stageMatch =
            trigger.workflowStages?.includes(context.stageCompleted.stage) ??
            true;
          conditions.push({
            condition: 'stage_completion',
            met: stageMatch,
            value: context.stageCompleted.stage,
            expected: trigger.workflowStages,
            description: 'Completed stage must match trigger criteria',
          });

          if (stageMatch) {
            reasons.push(`Stage completed: ${context.stageCompleted.stage}`);
            confidence = 0.95;
          } else {
            shouldTrigger = false;
            reasons.push('Completed stage does not match trigger criteria');
          }
        } else {
          shouldTrigger = false;
          reasons.push('No stage completion context provided');
        }
        break;

      default:
        shouldTrigger = true;
        reasons.push('Manual trigger or default trigger type');
        confidence = 0.8;
    }

    return { shouldTrigger, confidence, reasons, conditions };
  }

  // Helper methods
  private async getCaseWithDocuments(caseId: string): Promise<any> {
    return await this.prismaService.case.findUnique({
      where: { id: caseId },
      include: {
        documents: {
          orderBy: { uploadedAt: 'desc' },
        },
        activities: {
          orderBy: { createdAt: 'desc' },
          take: 10,
        },
        generatedDocuments: {
          where: { isLatest: true },
          orderBy: { createdAt: 'desc' },
        },
      },
    });
  }

  private analyzeStageIndicators(caseData: any): string[] {
    const indicators: string[] = [];

    // Status-based indicators
    indicators.push(`Case status: ${caseData.status}`);

    // Document-based indicators
    const docTypes = caseData.documents?.map((d: any) => d.documentType) || [];
    if (docTypes.length > 0) {
      indicators.push(`Documents filed: ${docTypes.slice(0, 3).join(', ')}`);
    }

    // Time-based indicators
    const daysSinceFiling = Math.floor(
      (new Date().getTime() - new Date(caseData.filingDate).getTime()) /
        (1000 * 60 * 60 * 24),
    );
    indicators.push(`Days since filing: ${daysSinceFiling}`);

    return indicators;
  }

  private predictNextStages(
    currentStage: { stage: string },
    caseData: any,
  ): string[] {
    const nextStageMap: Record<string, string[]> = {
      FILING: ['SERVICE'],
      SERVICE: ['DEFENCE', 'PRELIMINARY_OBJECTIONS'],
      DEFENCE: ['PRE_TRIAL', 'PRELIMINARY_OBJECTIONS'],
      PRELIMINARY_OBJECTIONS: ['DEFENCE', 'PRE_TRIAL'],
      PRE_TRIAL: ['EVIDENCE'],
      EVIDENCE: ['SUBMISSIONS'],
      SUBMISSIONS: ['JUDGMENT'],
      JUDGMENT: ['POST_JUDGMENT', 'APPEAL'],
      POST_JUDGMENT: ['APPEAL'],
      APPEAL: ['POST_JUDGMENT'],
    };

    return nextStageMap[currentStage.stage] || [];
  }

  private async identifyAutoTriggers(
    caseData: any,
    currentStage: string,
  ): Promise<string[]> {
    const triggers = await this.prismaService.workflowTrigger.findMany({
      where: {
        isActive: true,
        autoGenerate: true,
      },
      select: { name: true, workflowStages: true },
    });

    // Filter triggers that match the current stage
    const matchingTriggers = triggers.filter((trigger) => {
      const stages = (trigger.workflowStages as string[]) || [];
      return stages.includes(currentStage);
    });

    return matchingTriggers.map((t) => t.name);
  }

  private analyzeRecentActivities(activities: any[]): { stage: string | null } {
    // Analyze recent activities to infer stage changes
    // This is simplified - in reality, you'd parse activity descriptions
    return { stage: null };
  }

  private hasPrelimiinaryObjection(documents: any[]): boolean {
    return documents.some(
      (doc) => doc.documentType === 'PRELIMINARY_OBJECTION',
    );
  }

  private isMoreAdvancedStage(stage1: string, stage2: string): boolean {
    const stageOrder = [
      'FILING',
      'SERVICE',
      'DEFENCE',
      'PRELIMINARY_OBJECTIONS',
      'PRE_TRIAL',
      'EVIDENCE',
      'SUBMISSIONS',
      'JUDGMENT',
      'POST_JUDGMENT',
      'APPEAL',
    ];

    const index1 = stageOrder.indexOf(stage1);
    const index2 = stageOrder.indexOf(stage2);

    return index1 > index2;
  }

  private hasServiceDocument(documents: any[]): boolean {
    const serviceDocTypes = [
      'AFFIDAVIT_OF_SERVICE',
      'PLAINT_COPY_FOR_SERVICE',
    ];
    return documents.some((doc) => serviceDocTypes.includes(doc.documentType));
  }

  private getServiceDate(documents: any[]): Date | null {
    const serviceDoc = documents.find((doc) =>
      [
        'AFFIDAVIT_OF_SERVICE',
        'PLAINT_COPY_FOR_SERVICE',
      ].includes(doc.documentType),
    );
    return serviceDoc ? new Date(serviceDoc.uploadedAt) : null;
  }

  private getJudgmentReservationDate(caseData: any): Date | null {
    // This would typically come from hearing records or case activities
    // For now, use the date when status changed to JUDGMENT_RESERVED
    return caseData.updatedAt ? new Date(caseData.updatedAt) : null;
  }

  private determineCourtLevel(caseNumber: string): string {
    if (caseNumber.includes('SCCA') || caseNumber.includes('SCPE'))
      return 'SUPREME';
    if (caseNumber.includes('CA') || caseNumber.includes('CACA'))
      return 'APPEAL';
    if (caseNumber.includes('HCCC') || caseNumber.includes('HC'))
      return 'HIGH_COURT';
    return 'MAGISTRATE';
  }

  private estimateGenerationTime(documentType: DocumentGenerationType): number {
    // Estimated generation time in minutes
    const timeEstimates: Record<DocumentGenerationType, number> = {
      [DocumentGenerationType.JUDGMENT_CIVIL]: 15,
      [DocumentGenerationType.JUDGMENT_CRIMINAL]: 12,
      [DocumentGenerationType.RULING_PRELIMINARY_OBJECTION]: 8,
      [DocumentGenerationType.RULING_APPLICATION]: 6,
      [DocumentGenerationType.ORDER_PROCEDURAL]: 3,
      [DocumentGenerationType.ORDER_FINAL]: 5,
      [DocumentGenerationType.ORDER_INTERIM]: 4,
      [DocumentGenerationType.DECREE]: 5,
      [DocumentGenerationType.NOTICE]: 2,
      [DocumentGenerationType.DIRECTIVE]: 3,
      [DocumentGenerationType.CUSTOM]: 8, // Custom documents vary, use moderate estimate
    };

    return timeEstimates[documentType] || 5;
  }
}
