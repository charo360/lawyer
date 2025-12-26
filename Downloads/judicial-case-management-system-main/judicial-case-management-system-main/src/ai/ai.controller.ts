import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Body,
  Param,
  UseGuards,
  HttpStatus,
  HttpCode,
  BadRequestException,
  ConflictException,
  NotFoundException,
  Query,
  Res,
} from '@nestjs/common';
import { Response } from 'express';
import { IsArray, IsString, ArrayNotEmpty, IsOptional } from 'class-validator';
import { CaseAnalyzerService } from './services/case-analyzer.service';
import { DocumentGenerationService } from './services/document-generation.service';
import { WorkflowDetectionService } from './services/workflow-detection.service';
import { TemplateManagementService } from './services/template-management.service';
import { LegalStandardsService } from './services/legal-standards.service';
import { IntelligentDocumentAnalyzerService } from './services/intelligent-document-analyzer.service';
import { SmartRoutingService } from './services/smart-routing.service';
import { DocumentExportService } from './document-export.service';

// DTOs for bulk operations
export class BulkCaseCreationDto {
  @IsArray()
  @ArrayNotEmpty({ message: 'Extraction IDs array cannot be empty' })
  @IsString({ each: true, message: 'Each extraction ID must be a string' })
  extractionIds: string[];
}

export class DocumentGroupingDto {
  @IsArray()
  @ArrayNotEmpty({ message: 'Document IDs array cannot be empty' })
  @IsString({ each: true, message: 'Each document ID must be a string' })
  documentIds: string[];
}

export class CreateCaseFromDocumentsDto {
  @IsArray()
  @ArrayNotEmpty({ message: 'Document IDs array cannot be empty' })
  @IsString({ each: true, message: 'Each document ID must be a string' })
  documentIds: string[];

  @IsString()
  priority?: string;

  @IsString()
  notes?: string;

  assignToSelf?: boolean;
}

// DTOs for intelligent document generation
export class IntelligentGenerationDto {
  @IsString()
  caseId: string;

  @IsString()
  userIntent: string;

  @IsOptional()
  @IsString()
  customInstructions?: string;

  @IsOptional()
  documentType?: DocumentGenerationType;

  @IsOptional()
  @IsString()
  urgency?: 'LOW' | 'NORMAL' | 'HIGH';
}

export class ChargeSheetValidationDto {
  @IsString()
  caseId: string;

  @IsString()
  chargeSheetContent?: string;
}

export class DocumentSuggestionsDto {
  @IsString()
  caseId: string;

  @IsString()
  userRequest?: string;
}

export class SmartRoutingDto {
  @IsString()
  caseId: string;

  @IsString()
  userMessage: string;

  requestType?: 'DOCUMENT_GENERATION' | 'LEGAL_INQUIRY' | 'GENERAL';

  urgency?: 'LOW' | 'NORMAL' | 'HIGH';

  sessionId?: string;
}
import { PrismaService } from '../database/prisma.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import {
  UserRole,
  CaseType,
  DocumentGenerationType,
  DocumentGenerationStatus,
  GenerationTriggerType,
} from '@prisma/client';
import { ParseCuidPipe } from '../common/pipes/parse-cuid.pipe';
import {
  CreateDocumentGenerationDto,
  UpdateGeneratedDocumentDto,
  ReviewDocumentDto,
  BulkGenerateDocumentsDto,
  CreateTemplateDto,
  UpdateTemplateDto,
  CreateWorkflowTriggerDto,
  UpdateWorkflowTriggerDto,
  GetDocumentsQueryDto,
  GetTemplatesQueryDto,
} from './dto/document-generation.dto';

@Controller('ai')
@UseGuards(JwtAuthGuard, RolesGuard)
export class AiController {
  constructor(
    private readonly caseAnalyzerService: CaseAnalyzerService,
    private readonly prismaService: PrismaService,
    private readonly documentGenerationService: DocumentGenerationService,
    private readonly workflowDetectionService: WorkflowDetectionService,
    private readonly templateManagementService: TemplateManagementService,
    private readonly legalStandardsService: LegalStandardsService,
    private readonly intelligentDocumentAnalyzer: IntelligentDocumentAnalyzerService,
    private readonly smartRoutingService: SmartRoutingService,
    private readonly documentExportService: DocumentExportService,
  ) {}

  @Get('extractions/:documentId')
  @Roles(UserRole.ADMIN, UserRole.REGISTRAR, UserRole.JUDGE, UserRole.CLERK)
  async getDocumentExtraction(
    @Param('documentId', ParseCuidPipe) documentId: string,
  ) {
    const extraction = await this.prismaService.caseExtraction.findFirst({
      where: { documentId },
      include: {
        sourceDocument: {
          select: {
            id: true,
            originalName: true,
            documentType: true,
            uploadedAt: true,
          },
        },
      },
      orderBy: { extractedAt: 'desc' },
    });

    return {
      extraction,
      hasExtraction: !!extraction,
      canCreateCase:
        extraction &&
        !extraction.caseCreated &&
        extraction.extractionStatus === 'COMPLETED',
    };
  }

  @Post('extractions/:extractionId/create-case')
  @Roles(UserRole.ADMIN, UserRole.REGISTRAR, UserRole.JUDGE)
  @HttpCode(HttpStatus.CREATED)
  async createCaseFromExtraction(
    @Param('extractionId', ParseCuidPipe) extractionId: string,
    @CurrentUser('id') currentUserId: string,
  ) {
    try {
      const caseId = await this.caseAnalyzerService.createCaseFromExtraction(
        extractionId,
        currentUserId,
      );

      const newCase = await this.prismaService.case.findUnique({
        where: { id: caseId },
        include: {
          judge: {
            select: {
              id: true,
              fullName: true,
              title: true,
            },
          },
        },
      });

      return {
        success: true,
        message: 'Case created successfully from AI extraction',
        case: newCase,
      };
    } catch (error) {
      // Handle specific error cases with proper HTTP status codes
      if (error.message === 'Case extraction not found') {
        throw new NotFoundException({
          success: false,
          message: 'Case extraction not found',
          error: 'EXTRACTION_NOT_FOUND',
        });
      }

      if (error.message === 'Case already created from this extraction') {
        // Get the existing case to return it
        const extraction = await this.prismaService.caseExtraction.findUnique({
          where: { id: extractionId },
          include: {
            case: {
              include: {
                judge: {
                  select: {
                    id: true,
                    fullName: true,
                    title: true,
                  },
                },
              },
            },
          },
        });

        throw new ConflictException({
          success: false,
          message:
            'A case has already been created from this document extraction',
          error: 'CASE_ALREADY_EXISTS',
          existingCase: extraction?.case || null,
        });
      }

      if (error.message.includes('Failed to create case after')) {
        throw new ConflictException({
          success: false,
          message:
            'Unable to generate unique case number after multiple attempts',
          error: 'CASE_NUMBER_COLLISION',
        });
      }

      // Re-throw other errors as bad request
      throw new BadRequestException({
        success: false,
        message: error.message || 'Failed to create case from extraction',
        error: 'CASE_CREATION_FAILED',
      });
    }
  }

  @Get('extractions/:extractionId/preview')
  @Roles(UserRole.ADMIN, UserRole.REGISTRAR, UserRole.JUDGE, UserRole.CLERK)
  async previewCaseFromExtraction(
    @Param('extractionId', ParseCuidPipe) extractionId: string,
  ) {
    const extraction = await this.prismaService.caseExtraction.findUnique({
      where: { id: extractionId },
    });

    if (!extraction) {
      throw new Error('Extraction not found');
    }

    // Preview what the case would look like without creating it
    const preview = {
      caseNumber: extraction.extractedCaseNumber || 'Auto-generated',
      title: this.generatePreviewTitle(extraction),
      type: this.determinePreviewCaseType(extraction),
      description: extraction.factsInBrief,
      summary: extraction.causeOfAction,
      parties: {
        plaintiffs: extraction.plaintiffs || [],
        defendants: extraction.defendants || [],
      },
      advocates: extraction.advocates || [],
      claimAmount: extraction.claimAmount,
      isUrgent: extraction.isUrgent,
      legalIssues: extraction.legalIssues || [],
      reliefSought: extraction.reliefSought || [],
      confidence: extraction.confidenceScore,
    };

    return {
      preview,
      extraction: {
        id: extraction.id,
        documentType: extraction.documentClassification,
        confidence: extraction.confidenceScore,
        extractedAt: extraction.extractedAt,
      },
    };
  }

  @Post('reanalyze/:documentId')
  @Roles(UserRole.ADMIN, UserRole.REGISTRAR)
  @HttpCode(HttpStatus.ACCEPTED)
  async reanalyzeDocument(
    @Param('documentId', ParseCuidPipe) documentId: string,
  ) {
    const document = await this.prismaService.document.findUnique({
      where: { id: documentId },
      select: {
        id: true,
        originalName: true,
        extractedText: true,
      },
    });

    if (!document) {
      throw new Error('Document not found');
    }

    if (!document.extractedText) {
      throw new Error('Document has no extracted text to analyze');
    }

    // Delete existing extractions
    await this.prismaService.caseExtraction.deleteMany({
      where: { documentId },
    });

    // Trigger new analysis
    await this.caseAnalyzerService.analyzeDocument(
      documentId,
      document.extractedText,
      document.originalName,
    );

    return {
      message: 'Document reanalysis initiated',
      documentId,
    };
  }

  private generatePreviewTitle(extraction: any): string {
    const plaintiffs = extraction.plaintiffs || [];
    const defendants = extraction.defendants || [];

    if (plaintiffs.length > 0 && defendants.length > 0) {
      const plaintiff = plaintiffs[0].name;
      const defendant = defendants[0].name;
      return `${plaintiff} v. ${defendant}${defendants.length > 1 ? ' & Others' : ''}`;
    }

    return extraction.causeOfAction || 'Legal Matter';
  }

  private determinePreviewCaseType(extraction: any): CaseType {
    const causeOfAction = (extraction.causeOfAction || '').toLowerCase();
    const facts = (extraction.factsInBrief || '').toLowerCase();
    const combined = `${causeOfAction} ${facts}`;

    if (
      combined.includes('contract') ||
      combined.includes('commercial') ||
      combined.includes('business')
    ) {
      return CaseType.COMMERCIAL;
    }
    if (
      combined.includes('land') ||
      combined.includes('property') ||
      combined.includes('environment')
    ) {
      return CaseType.LAND;
    }
    if (
      combined.includes('marriage') ||
      combined.includes('family') ||
      combined.includes('divorce')
    ) {
      return CaseType.FAMILY;
    }
    if (
      combined.includes('succession') ||
      combined.includes('estate') ||
      combined.includes('inheritance')
    ) {
      return CaseType.SUCCESSION;
    }
    if (
      combined.includes('constitutional') ||
      combined.includes('rights') ||
      combined.includes('fundamental')
    ) {
      return CaseType.CONSTITUTIONAL;
    }
    if (
      combined.includes('employment') ||
      combined.includes('labour') ||
      combined.includes('worker')
    ) {
      return CaseType.EMPLOYMENT;
    }

    return CaseType.CIVIL;
  }

  @Post('extractions/group-by-documents')
  @Roles(UserRole.ADMIN, UserRole.REGISTRAR, UserRole.JUDGE, UserRole.CLERK)
  async getExtractionsByDocuments(@Body() groupingDto: DocumentGroupingDto) {
    try {
      // Get all extractions for the provided document IDs
      const extractions = await this.prismaService.caseExtraction.findMany({
        where: {
          documentId: { in: groupingDto.documentIds },
          extractionStatus: 'COMPLETED',
        },
        include: {
          sourceDocument: {
            select: {
              id: true,
              originalName: true,
              documentType: true,
              uploadedAt: true,
            },
          },
        },
        orderBy: { extractedAt: 'desc' },
      });

      // Group the extractions using the AI service
      const extractionIds = extractions.map((e) => e.id);
      const groups =
        await this.caseAnalyzerService.groupRelatedExtractions(extractionIds);

      return {
        success: true,
        message: `Found ${extractions.length} extractions grouped into ${groups.length} related case(s)`,
        totalExtractions: extractions.length,
        groups: groups.map((group) => ({
          groupId: group.groupId,
          extractionCount: group.extractions.length,
          confidence: group.confidence,
          suggestedCaseTitle: group.suggestedCaseTitle,
          commonCaseNumber: group.commonCaseNumber,
          documents: group.extractions.map((e) => ({
            id: e.id,
            documentId: e.sourceDocument?.id,
            documentName: e.sourceDocument?.originalName,
            documentType: e.sourceDocument?.documentType,
            confidence: e.confidenceScore,
            extractedAt: e.extractedAt,
          })),
          consolidatedPreview: {
            parties: group.commonParties,
            causeOfAction: group.consolidatedData.causeOfAction,
            claimAmount: group.consolidatedData.claimAmount,
            isUrgent: group.consolidatedData.isUrgent,
            legalIssues: group.consolidatedData.legalIssues?.slice(0, 3), // Preview first 3
          },
        })),
        canCreateCases: groups.length > 0,
      };
    } catch (error) {
      throw new BadRequestException({
        success: false,
        message: `Failed to group extractions: ${error.message}`,
        error: 'GROUPING_FAILED',
      });
    }
  }

  @Post('extractions/create-bulk-case')
  @Roles(UserRole.ADMIN, UserRole.REGISTRAR, UserRole.JUDGE)
  @HttpCode(HttpStatus.CREATED)
  async createCaseFromBulkExtractions(
    @Body() bulkDto: BulkCaseCreationDto,
    @CurrentUser('id') currentUserId: string,
  ) {
    try {
      const result =
        await this.caseAnalyzerService.createCaseFromBulkExtractions(
          bulkDto.extractionIds,
          currentUserId,
        );

      if (!result.success) {
        throw new BadRequestException({
          success: false,
          message: result.message,
          error: 'BULK_CASE_CREATION_FAILED',
          details: result.errors,
        });
      }

      return {
        success: true,
        message: result.message,
        case: result.case,
        caseId: result.caseId,
        statistics: {
          groupsProcessed: result.groupsProcessed,
          extractionsProcessed: result.extractionsProcessed,
          documentsLinked: result.case?.documents?.length || 0,
        },
      };
    } catch (error) {
      // Handle specific error cases
      if (error.message?.includes('No valid extractions found')) {
        throw new NotFoundException({
          success: false,
          message: 'No valid extractions found for bulk case creation',
          error: 'NO_VALID_EXTRACTIONS',
        });
      }

      if (error.message?.includes('Case already created')) {
        throw new ConflictException({
          success: false,
          message:
            'One or more extractions have already been used to create cases',
          error: 'EXTRACTIONS_ALREADY_USED',
        });
      }

      throw new BadRequestException({
        success: false,
        message: error.message || 'Failed to create case from bulk extractions',
        error: 'BULK_CASE_CREATION_FAILED',
      });
    }
  }

  @Post('cases/create-from-documents')
  @Roles(UserRole.ADMIN, UserRole.REGISTRAR, UserRole.JUDGE)
  @HttpCode(HttpStatus.CREATED)
  async createCaseFromDocuments(
    @Body() dto: CreateCaseFromDocumentsDto,
    @CurrentUser('id') currentUserId: string,
  ) {
    try {
      const result = await this.caseAnalyzerService.createCaseFromDocuments(
        dto.documentIds,
        currentUserId,
        {
          priority: dto.priority || 'MEDIUM',
          notes: dto.notes || '',
          assignToSelf: dto.assignToSelf !== false,
        },
      );

      if (!result.success) {
        throw new BadRequestException({
          success: false,
          message: result.message,
          error: 'CASE_CREATION_FROM_DOCUMENTS_FAILED',
          details: result.errors,
        });
      }

      return {
        success: true,
        message: result.message,
        case: result.case,
        caseId: result.caseId,
        extractionStatus: {
          total: result.extractionsTotal,
          completed: result.extractionsCompleted,
          pending: result.extractionsPending,
          failed: result.extractionsFailed,
        },
        statistics: {
          documentsLinked: result.case?.documents?.length || 0,
        },
      };
    } catch (error) {
      // Handle specific error cases
      if (error.message?.includes('No documents found')) {
        throw new NotFoundException({
          success: false,
          message: 'No valid documents found for case creation',
          error: 'NO_VALID_DOCUMENTS',
        });
      }

      if (error.message?.includes('All documents already linked')) {
        throw new ConflictException({
          success: false,
          message: 'All documents are already linked to existing cases',
          error: 'DOCUMENTS_ALREADY_LINKED',
        });
      }

      throw new BadRequestException({
        success: false,
        message: error.message || 'Failed to create case from documents',
        error: 'CASE_CREATION_FROM_DOCUMENTS_FAILED',
      });
    }
  }

  @Get('documents/:documentId/suggestions')
  @Roles(UserRole.ADMIN, UserRole.REGISTRAR, UserRole.JUDGE, UserRole.CLERK)
  async getSmartWorkflowSuggestions(
    @Param('documentId', ParseCuidPipe) documentId: string,
  ) {
    try {
      // Get the document's extraction
      const extraction = await this.prismaService.caseExtraction.findFirst({
        where: { documentId },
        include: {
          sourceDocument: {
            select: {
              id: true,
              originalName: true,
              documentType: true,
              caseId: true,
            },
          },
        },
        orderBy: { extractedAt: 'desc' },
      });

      if (!extraction) {
        return {
          hasExtraction: false,
          suggestion: 'Document needs to be processed for AI analysis first',
          nextAction: 'WAIT_FOR_PROCESSING',
        };
      }

      // If document already has a case, suggest viewing the case
      if (extraction.sourceDocument?.caseId) {
        return {
          hasExtraction: true,
          hasCase: true,
          suggestion: 'Document is already linked to a case',
          nextAction: 'VIEW_CASE',
          caseId: extraction.sourceDocument.caseId,
        };
      }

      // If extraction already created a case, inform user
      if (extraction.caseCreated) {
        return {
          hasExtraction: true,
          caseAlreadyCreated: true,
          suggestion: 'This extraction has already been used to create a case',
          nextAction: 'VIEW_CASE',
          caseId: extraction.caseId,
        };
      }

      // Look for other related extractions that could be grouped
      const allPendingExtractions =
        await this.prismaService.caseExtraction.findMany({
          where: {
            caseCreated: false,
            extractionStatus: 'COMPLETED',
            id: { not: extraction.id },
          },
          include: {
            sourceDocument: {
              select: {
                id: true,
                originalName: true,
                documentType: true,
              },
            },
          },
        });

      if (allPendingExtractions.length > 0) {
        // Check if current extraction can be grouped with others
        const groups = await this.caseAnalyzerService.groupRelatedExtractions([
          extraction.id,
          ...allPendingExtractions.map((e) => e.id),
        ]);

        const currentGroup = groups.find((g) =>
          g.extractions.some((e) => e.id === extraction.id),
        );

        if (currentGroup && currentGroup.extractions.length > 1) {
          return {
            hasExtraction: true,
            canGroup: true,
            suggestion: `This document can be grouped with ${currentGroup.extractions.length - 1} other related document(s) to create a single case`,
            nextAction: 'CREATE_BULK_CASE',
            groupDetails: {
              groupId: currentGroup.groupId,
              totalDocuments: currentGroup.extractions.length,
              suggestedTitle: currentGroup.suggestedCaseTitle,
              confidence: currentGroup.confidence,
              extractionIds: currentGroup.extractions.map((e) => e.id),
            },
          };
        }
      }

      // Default: single document case creation
      return {
        hasExtraction: true,
        canCreateCase: true,
        suggestion: 'Ready to create a case from this document',
        nextAction: 'CREATE_SINGLE_CASE',
        extractionId: extraction.id,
      };
    } catch (error) {
      throw new BadRequestException({
        success: false,
        message: `Failed to get workflow suggestions: ${error.message}`,
        error: 'SUGGESTION_FAILED',
      });
    }
  }

  // =====================================
  // DOCUMENT GENERATION ENDPOINTS
  // =====================================

  @Post('documents/generate')
  @Roles(UserRole.ADMIN, UserRole.REGISTRAR, UserRole.JUDGE)
  @HttpCode(HttpStatus.CREATED)
  async generateDocument(
    @Body() createDto: CreateDocumentGenerationDto,
    @CurrentUser('id') currentUserId: string,
  ) {
    try {
      const result = await this.documentGenerationService.generateDocument(
        createDto.caseId,
        createDto.documentType,
        createDto.templateId,
        createDto.triggerType,
        createDto.triggerContext,
        createDto.customPrompt,
        currentUserId,
      );

      return {
        success: true,
        message: 'Document generated successfully',
        document: result,
      };
    } catch (error) {
      throw new BadRequestException({
        success: false,
        message: error.message || 'Failed to generate document',
        error: 'DOCUMENT_GENERATION_FAILED',
      });
    }
  }

  @Post('documents/generate/bulk')
  @Roles(UserRole.ADMIN, UserRole.REGISTRAR, UserRole.JUDGE)
  @HttpCode(HttpStatus.CREATED)
  async generateBulkDocuments(
    @Body() bulkDto: BulkGenerateDocumentsDto,
    @CurrentUser('id') currentUserId: string,
  ) {
    try {
      const results = await Promise.allSettled(
        bulkDto.caseIds.map((caseId) =>
          this.documentGenerationService.generateDocument(
            caseId,
            bulkDto.documentType,
            bulkDto.templateId,
            GenerationTriggerType.MANUAL,
            {},
            undefined,
            currentUserId,
          ),
        ),
      );

      const successful = results.filter((r) => r.status === 'fulfilled').length;
      const failed = results.filter((r) => r.status === 'rejected').length;

      return {
        success: true,
        message: `Bulk generation completed: ${successful} successful, ${failed} failed`,
        results: {
          successful,
          failed,
          total: bulkDto.caseIds.length,
        },
      };
    } catch (error) {
      throw new BadRequestException({
        success: false,
        message: error.message || 'Failed to generate documents in bulk',
        error: 'BULK_GENERATION_FAILED',
      });
    }
  }

  @Get('documents/:documentId')
  @Roles(UserRole.ADMIN, UserRole.REGISTRAR, UserRole.JUDGE, UserRole.CLERK)
  async getGeneratedDocument(
    @Param('documentId', ParseCuidPipe) documentId: string,
  ) {
    try {
      const document = await this.prismaService.generatedDocument.findUnique({
        where: { id: documentId },
        include: {
          case: { select: { caseNumber: true, title: true } },
          template: { select: { name: true, type: true } },
          generator: { select: { fullName: true } },
          reviewer: { select: { fullName: true } },
          approver: { select: { fullName: true } },
        },
      });

      if (!document) {
        throw new NotFoundException(
          `Generated document with ID ${documentId} not found`,
        );
      }

      return {
        success: true,
        document,
      };
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      throw new BadRequestException({
        success: false,
        message: error.message || 'Failed to retrieve generated document',
        error: 'DOCUMENT_RETRIEVAL_FAILED',
      });
    }
  }

  @Put('documents/:documentId')
  @Roles(UserRole.ADMIN, UserRole.REGISTRAR, UserRole.JUDGE)
  async updateGeneratedDocument(
    @Param('documentId', ParseCuidPipe) documentId: string,
    @Body() updateDto: UpdateGeneratedDocumentDto,
    @CurrentUser('id') currentUserId: string,
  ) {
    try {
      const updatedDocument = await this.prismaService.generatedDocument.update(
        {
          where: { id: documentId },
          data: {
            ...updateDto,
            // Track who made the update
            ...(updateDto.status && { lastModifiedBy: currentUserId }),
          },
        },
      );

      return {
        success: true,
        message: 'Document updated successfully',
        document: updatedDocument,
      };
    } catch (error) {
      throw new BadRequestException({
        success: false,
        message: error.message || 'Failed to update generated document',
        error: 'DOCUMENT_UPDATE_FAILED',
      });
    }
  }

  @Post('documents/:documentId/review')
  @Roles(UserRole.ADMIN, UserRole.REGISTRAR, UserRole.JUDGE)
  async reviewDocument(
    @Param('documentId', ParseCuidPipe) documentId: string,
    @Body() reviewDto: ReviewDocumentDto,
    @CurrentUser('id') currentUserId: string,
  ) {
    try {
      const updateData: any = {
        status: reviewDto.status,
        reviewNotes: reviewDto.reviewNotes,
        currentReviewer: currentUserId,
      };

      if (reviewDto.status === 'APPROVED') {
        updateData.approvedBy = currentUserId;
        updateData.approvedAt = new Date();
      } else if (reviewDto.status === 'REJECTED') {
        updateData.rejectedBy = currentUserId;
        updateData.rejectedAt = new Date();
        updateData.rejectionReason = reviewDto.rejectionReason;
      }

      const reviewedDocument =
        await this.prismaService.generatedDocument.update({
          where: { id: documentId },
          data: updateData,
        });

      return {
        success: true,
        message: `Document ${reviewDto.status.toLowerCase()} successfully`,
        document: reviewedDocument,
      };
    } catch (error) {
      throw new BadRequestException({
        success: false,
        message: error.message || 'Failed to review document',
        error: 'DOCUMENT_REVIEW_FAILED',
      });
    }
  }

  @Get('documents')
  @Roles(UserRole.ADMIN, UserRole.REGISTRAR, UserRole.JUDGE, UserRole.CLERK)
  async listGeneratedDocuments(@Query() queryDto: GetDocumentsQueryDto) {
    try {
      const {
        page = 1,
        limit = 20,
        sortBy = 'createdAt',
        sortOrder = 'desc',
      } = queryDto;
      const skip = (page - 1) * limit;

      const where: any = {};
      if (queryDto.caseId) where.caseId = queryDto.caseId;
      if (queryDto.documentType) where.documentType = queryDto.documentType;
      if (queryDto.status) where.status = queryDto.status;
      if (queryDto.templateId) where.templateId = queryDto.templateId;
      if (queryDto.generatedBy) where.generatedBy = queryDto.generatedBy;
      if (queryDto.currentReviewer)
        where.currentReviewer = queryDto.currentReviewer;
      if (queryDto.isLatest !== undefined) where.isLatest = queryDto.isLatest;

      if (queryDto.search) {
        where.OR = [
          { title: { contains: queryDto.search, mode: 'insensitive' } },
          { content: { contains: queryDto.search, mode: 'insensitive' } },
        ];
      }

      const [documents, total] = await Promise.all([
        this.prismaService.generatedDocument.findMany({
          where,
          skip,
          take: limit,
          orderBy: { [sortBy]: sortOrder },
          include: {
            case: { select: { caseNumber: true, title: true } },
            template: { select: { name: true } },
            generator: { select: { fullName: true } },
          },
        }),
        this.prismaService.generatedDocument.count({ where }),
      ]);

      return {
        success: true,
        documents,
        pagination: {
          page,
          limit,
          total,
          pages: Math.ceil(total / limit),
        },
      };
    } catch (error) {
      throw new BadRequestException({
        success: false,
        message: error.message || 'Failed to list generated documents',
        error: 'DOCUMENT_LIST_FAILED',
      });
    }
  }

  // =====================================
  // GENERATED DOCUMENTS - CASE-SPECIFIC ENDPOINTS
  // =====================================

  @Get('documents/case/:caseId')
  @Roles(UserRole.ADMIN, UserRole.REGISTRAR, UserRole.JUDGE, UserRole.CLERK)
  async getGeneratedDocumentsByCase(
    @Param('caseId', ParseCuidPipe) caseId: string,
    @Query('status') status?: DocumentGenerationStatus,
    @Query('documentType') documentType?: DocumentGenerationType,
    @Query('limit') limit?: number,
    @Query('sortBy') sortBy?: string,
    @Query('sortOrder') sortOrder?: 'asc' | 'desc',
  ) {
    try {
      const where: any = { caseId, isLatest: true };
      if (status) where.status = status;
      if (documentType) where.documentType = documentType;

      const documents = await this.prismaService.generatedDocument.findMany({
        where,
        take: limit || 50,
        orderBy: { [sortBy || 'createdAt']: sortOrder || 'desc' },
        select: {
          id: true,
          documentType: true,
          title: true,
          status: true,
          confidence: true,
          createdAt: true,
          updatedAt: true,
          version: true,
          generatedBy: true,
          citationsIncluded: true,
          precedentsUsed: true,
          legalIssues: true,
          currentReviewer: true,
          approvedAt: true,
          rejectedAt: true,
          // Don't include full content in list view for performance
          content: false,
        },
      });

      return {
        success: true,
        caseId,
        count: documents.length,
        documents,
      };
    } catch (error) {
      throw new BadRequestException({
        success: false,
        message: error.message || 'Failed to fetch generated documents',
        error: 'DOCUMENTS_FETCH_FAILED',
      });
    }
  }

  @Patch('documents/:documentId/content')
  @Roles(UserRole.ADMIN, UserRole.REGISTRAR, UserRole.JUDGE)
  async updateDocumentContent(
    @Param('documentId', ParseCuidPipe) documentId: string,
    @Body() updateDto: { content: string; title?: string },
    @CurrentUser('id') currentUserId: string,
  ) {
    try {
      // Fetch the current document
      const currentDoc = await this.prismaService.generatedDocument.findUnique({
        where: { id: documentId },
      });

      if (!currentDoc) {
        throw new NotFoundException('Document not found');
      }

      // If this is the latest version, create a new version
      if (currentDoc.isLatest) {
        // Mark current as not latest
        await this.prismaService.generatedDocument.update({
          where: { id: documentId },
          data: { isLatest: false },
        });

        // Create new version
        const newVersion = await this.prismaService.generatedDocument.create({
          data: {
            documentType: currentDoc.documentType,
            title: updateDto.title || currentDoc.title,
            content: updateDto.content,
            status: currentDoc.status,
            caseId: currentDoc.caseId,
            templateId: currentDoc.templateId,
            triggerType: currentDoc.triggerType,
            triggerContext: currentDoc.triggerContext || undefined,
            aiModel: currentDoc.aiModel,
            prompt: currentDoc.prompt,
            confidence: currentDoc.confidence,
            generationTime: currentDoc.generationTime,
            citationsIncluded: currentDoc.citationsIncluded || undefined,
            precedentsUsed: currentDoc.precedentsUsed || undefined,
            legalIssues: currentDoc.legalIssues || undefined,
            reviewers: currentDoc.reviewers || undefined,
            version: currentDoc.version + 1,
            parentId: documentId,
            isLatest: true,
            generatedBy: currentDoc.generatedBy,
          },
        });

        return {
          success: true,
          message: 'Document updated with new version',
          document: newVersion,
          versionCreated: true,
        };
      } else {
        // Update the existing version
        const updated = await this.prismaService.generatedDocument.update({
          where: { id: documentId },
          data: {
            content: updateDto.content,
            title: updateDto.title || currentDoc.title,
            updatedAt: new Date(),
          },
        });

        return {
          success: true,
          message: 'Document content updated',
          document: updated,
          versionCreated: false,
        };
      }
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      throw new BadRequestException({
        success: false,
        message: error.message || 'Failed to update document content',
        error: 'CONTENT_UPDATE_FAILED',
      });
    }
  }

  @Get('documents/:documentId/download')
  @Roles(UserRole.ADMIN, UserRole.REGISTRAR, UserRole.JUDGE, UserRole.CLERK)
  async downloadGeneratedDocument(
    @Param('documentId', ParseCuidPipe) documentId: string,
    @Query('format') format: 'pdf' | 'docx' | 'txt' = 'pdf',
    @Res() response: Response,
  ) {
    try {
      const document = await this.prismaService.generatedDocument.findUnique({
        where: { id: documentId },
        include: {
          case: { select: { caseNumber: true, title: true } },
        },
      });

      if (!document) {
        throw new NotFoundException('Document not found');
      }

      // Set filename
      const filename = `${document.case.caseNumber}_${document.documentType}_${document.version}.${format}`;

      if (format === 'txt') {
        // Simple text export
        response.setHeader('Content-Type', 'text/plain');
        response.setHeader(
          'Content-Disposition',
          `attachment; filename="${filename}"`,
        );
        response.send(document.content);
      } else if (format === 'docx') {
        // Export as Word document with formatting
        const docxBuffer = await this.documentExportService.convertMarkdownToDocx(
          document.content,
          {
            title: document.title,
            caseNumber: document.case.caseNumber,
            documentType: document.documentType,
            version: document.version,
            createdAt: document.createdAt,
          },
        );

        response.setHeader(
          'Content-Type',
          this.documentExportService.getDocxMimeType(),
        );
        response.setHeader(
          'Content-Disposition',
          `attachment; filename="${filename}"`,
        );
        response.send(docxBuffer);
      } else if (format === 'pdf') {
        // TODO: Implement PDF export (requires different library)
        // For now, return error
        throw new BadRequestException({
          success: false,
          message: 'PDF export is not yet implemented. Please use DOCX or TXT format.',
          error: 'PDF_NOT_IMPLEMENTED',
        });
      }
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      throw new BadRequestException({
        success: false,
        message: error.message || 'Failed to download document',
        error: 'DOWNLOAD_FAILED',
      });
    }
  }

  // =====================================
  // INTELLIGENT DOCUMENT GENERATION ENDPOINTS
  // =====================================

  @Post('documents/generate-intelligent')
  @Roles(UserRole.ADMIN, UserRole.REGISTRAR, UserRole.JUDGE)
  @HttpCode(HttpStatus.CREATED)
  async generateIntelligentDocument(
    @Body() requestDto: IntelligentGenerationDto,
    @CurrentUser('id') currentUserId: string,
  ) {
    try {
      const result =
        await this.documentGenerationService.generateIntelligentDocument(
          {
            caseId: requestDto.caseId,
            userIntent: requestDto.userIntent,
            customInstructions: requestDto.customInstructions,
            documentType: requestDto.documentType,
            urgency: requestDto.urgency || 'NORMAL',
          },
          currentUserId,
        );

      return {
        success: true,
        message: this.getSuccessMessage(result.action),
        result,
      };
    } catch (error) {
      throw new BadRequestException({
        success: false,
        message: error.message || 'Intelligent document generation failed',
        error: 'INTELLIGENT_GENERATION_FAILED',
      });
    }
  }

  @Post('documents/validate-charge-sheet')
  @Roles(UserRole.ADMIN, UserRole.REGISTRAR, UserRole.JUDGE)
  @HttpCode(HttpStatus.OK)
  async validateChargeSheet(@Body() validationDto: ChargeSheetValidationDto) {
    try {
      const validation =
        await this.documentGenerationService.validateChargeSheet(
          validationDto.caseId,
          validationDto.chargeSheetContent,
        );

      return {
        success: true,
        message: validation.isValid
          ? 'Charge sheet validation passed'
          : 'Charge sheet has validation issues',
        validation,
      };
    } catch (error) {
      throw new BadRequestException({
        success: false,
        message: error.message || 'Charge sheet validation failed',
        error: 'CHARGE_SHEET_VALIDATION_FAILED',
      });
    }
  }

  @Get('documents/suggestions/:caseId')
  @Roles(UserRole.ADMIN, UserRole.REGISTRAR, UserRole.JUDGE, UserRole.CLERK)
  async getDocumentSuggestions(
    @Param('caseId', ParseCuidPipe) caseId: string,
    @Query('userRequest') userRequest?: string,
  ) {
    try {
      const suggestions =
        await this.documentGenerationService.getDocumentSuggestions(
          caseId,
          userRequest,
        );

      return {
        success: true,
        message: 'Document suggestions retrieved successfully',
        suggestions,
      };
    } catch (error) {
      throw new BadRequestException({
        success: false,
        message: error.message || 'Failed to get document suggestions',
        error: 'SUGGESTION_RETRIEVAL_FAILED',
      });
    }
  }

  @Get('workflow/analyze/:caseId')
  @Roles(UserRole.ADMIN, UserRole.REGISTRAR, UserRole.JUDGE, UserRole.CLERK)
  async analyzeCaseWorkflow(@Param('caseId', ParseCuidPipe) caseId: string) {
    try {
      const analysis =
        await this.intelligentDocumentAnalyzer.analyzeCaseRequirements(caseId);

      return {
        success: true,
        message: 'Case workflow analysis completed',
        analysis,
      };
    } catch (error) {
      throw new BadRequestException({
        success: false,
        message: error.message || 'Case workflow analysis failed',
        error: 'WORKFLOW_ANALYSIS_FAILED',
      });
    }
  }

  @Post('workflow/determine-action')
  @Roles(UserRole.ADMIN, UserRole.REGISTRAR, UserRole.JUDGE, UserRole.CLERK)
  @HttpCode(HttpStatus.OK)
  async determineWorkflowAction(
    @Body() requestDto: { caseId: string; userIntent: string },
  ) {
    try {
      const actionType =
        await this.intelligentDocumentAnalyzer.determineActionType(
          requestDto.caseId,
          requestDto.userIntent,
        );

      return {
        success: true,
        message: 'Action type determined successfully',
        actionType,
        recommendation: this.getActionRecommendation(actionType),
      };
    } catch (error) {
      throw new BadRequestException({
        success: false,
        message: error.message || 'Failed to determine workflow action',
        error: 'ACTION_DETERMINATION_FAILED',
      });
    }
  }

  // Helper methods for intelligent generation

  private getSuccessMessage(action: string): string {
    switch (action) {
      case 'DOCUMENT_GENERATED':
        return 'Document generated successfully using AI intelligence';
      case 'REDIRECTED_TO_CHAT':
        return 'Redirected to chat - interactive assistance is more appropriate';
      default:
        return 'Action completed successfully';
    }
  }

  private getActionRecommendation(actionType: string): string {
    switch (actionType) {
      case 'GENERATE_DOCUMENT':
        return 'Proceed with document generation - AI will work with available information';
      case 'USE_CHAT':
        return 'Use case chat for interactive legal assistance and research';
      default:
        return 'Please review case status and requirements';
    }
  }

  // =====================================
  // SMART ROUTING ENDPOINTS
  // =====================================

  @Post('smart-route')
  @Roles(UserRole.ADMIN, UserRole.REGISTRAR, UserRole.JUDGE, UserRole.CLERK)
  @HttpCode(HttpStatus.OK)
  async smartRoute(
    @Body() routingDto: SmartRoutingDto,
    @CurrentUser('id') currentUserId: string,
  ) {
    try {
      const result = await this.smartRoutingService.routeRequest({
        caseId: routingDto.caseId,
        userId: currentUserId,
        userMessage: routingDto.userMessage,
        context: {
          requestType: routingDto.requestType,
          urgency: routingDto.urgency,
          sessionId: routingDto.sessionId,
        },
      });

      return {
        success: true,
        message: 'Request routed successfully',
        result,
      };
    } catch (error) {
      throw new BadRequestException({
        success: false,
        message: error.message || 'Smart routing failed',
        error: 'SMART_ROUTING_FAILED',
      });
    }
  }

  @Post('smart-route/civil-stage-5')
  @Roles(UserRole.ADMIN, UserRole.REGISTRAR, UserRole.JUDGE, UserRole.CLERK)
  @HttpCode(HttpStatus.OK)
  async routeCivilStage5(
    @Body()
    routingDto: { caseId: string; userMessage: string; sessionId?: string },
    @CurrentUser('id') currentUserId: string,
  ) {
    try {
      const result = await this.smartRoutingService.handleCivilStage5Routing(
        routingDto.caseId,
        currentUserId,
        routingDto.userMessage,
        routingDto.sessionId,
      );

      return {
        success: true,
        message: 'Civil Stage 5 routing completed',
        result,
      };
    } catch (error) {
      throw new BadRequestException({
        success: false,
        message: error.message || 'Civil Stage 5 routing failed',
        error: 'CIVIL_STAGE_5_ROUTING_FAILED',
      });
    }
  }

  @Get('smart-route/suggestions/:caseId')
  @Roles(UserRole.ADMIN, UserRole.REGISTRAR, UserRole.JUDGE, UserRole.CLERK)
  async getRoutingSuggestions(
    @Param('caseId', ParseCuidPipe) caseId: string,
    @Query('userMessage') userMessage?: string,
  ) {
    try {
      if (!userMessage) {
        throw new BadRequestException(
          'userMessage query parameter is required',
        );
      }

      const suggestions = await this.smartRoutingService.getRoutingSuggestions(
        caseId,
        userMessage,
      );

      return {
        success: true,
        message: 'Routing suggestions retrieved successfully',
        suggestions,
      };
    } catch (error) {
      throw new BadRequestException({
        success: false,
        message: error.message || 'Failed to get routing suggestions',
        error: 'ROUTING_SUGGESTIONS_FAILED',
      });
    }
  }
}
