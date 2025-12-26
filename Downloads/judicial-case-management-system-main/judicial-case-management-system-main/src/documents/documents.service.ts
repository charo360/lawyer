import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
  ForbiddenException,
  Inject,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { AuditLogService } from '../common/filters/audit-log.service';
import { WINSTON_MODULE_PROVIDER } from 'nest-winston';
import { Logger as WinstonLogger } from 'winston';
import { ProcessingStatus, Prisma } from '@prisma/client';
import {
  FileStorageService,
  UploadResult,
} from './services/file-storage.service';
import {
  FileValidationService,
  FileValidationResult,
} from './services/file-validation.service';
import { DocumentProcessingService } from '../queue/services/document-processing.service';
import { OpenAIFileService } from './services/openai-file.service';
import { VectorStoreService } from '../case-chat/services/vector-store.service';
import { AssistantService } from '../case-chat/services/assistant.service';
import { DocumentProcessingEstimator } from './services/processing-estimator.service';

export interface UploadDocumentData {
  buffer: Buffer;
  originalName: string;
  mimeType: string;
  caseId?: string; // Optional for AI-driven case creation
  documentType: string;
  category?: string;
  title?: string;
  description?: string;
  confidentialityLevel?: string;
  uploadedById: string;
}

export interface DocumentSearchFilters {
  caseId?: string;
  documentType?: string;
  processingStatus?: ProcessingStatus;
  confidentialityLevel?: string;
  createdBy?: string;
  category?: string;
  fromDate?: Date;
  toDate?: Date;
  search?: string;
}

@Injectable()
export class DocumentsService {
  private readonly logger = new Logger(DocumentsService.name);

  constructor(
    private readonly prismaService: PrismaService,
    private readonly fileStorageService: FileStorageService,
    private readonly fileValidationService: FileValidationService,
    private readonly auditLogService: AuditLogService,
    private readonly documentProcessingService: DocumentProcessingService,
    private readonly openaiFileService: OpenAIFileService,
    private readonly vectorStoreService: VectorStoreService,
    private readonly assistantService: AssistantService,
    private readonly processingEstimator: DocumentProcessingEstimator,
    // Note: VectorSearchService removed - using OpenAI Assistants API
    @Inject(WINSTON_MODULE_PROVIDER)
    private readonly winstonLogger: WinstonLogger,
  ) {}

  /**
   * Upload and create a new document
   */
  async uploadDocument(data: UploadDocumentData) {
    try {
      this.winstonLogger.info('Document upload started', {
        caseId: data.caseId,
        originalName: data.originalName,
        documentType: data.documentType,
        uploadedBy: data.uploadedById,
        fileSize: data.buffer.length,
      });

      // 1. Validate the case exists and user has access (if caseId provided)
      if (data.caseId) {
        await this.validateCaseAccess(data.caseId, data.uploadedById);
      }

      // 2. Validate file content, type, and security
      this.winstonLogger.info('Starting file validation', {
        originalName: data.originalName,
        declaredMimeType: data.mimeType,
        fileSize: data.buffer.length,
        caseId: data.caseId,
      });

      const validationResult: FileValidationResult =
        await this.fileValidationService.validateFile(
          data.buffer,
          data.originalName,
          data.mimeType,
        );

      this.winstonLogger.info('File validation result', {
        originalName: data.originalName,
        isValid: validationResult.isValid,
        errors: validationResult.errors,
        detectedMimeType: validationResult.detectedMimeType,
        detectedExtension: validationResult.detectedExtension,
      });

      if (!validationResult.isValid) {
        throw new BadRequestException(
          `File validation failed: ${validationResult.errors.join(', ')}`,
        );
      }

      // 3. Check for duplicate files in the same case (if caseId provided)
      if (data.caseId) {
        const isDuplicate = await this.checkForDuplicateDocument(
          data.caseId,
          data.originalName,
          data.buffer,
        );

        if (isDuplicate) {
          throw new ConflictException(
            `A document with the same name and content already exists in this case`,
          );
        }
      }

      // 4. Upload file to DigitalOcean Spaces
      const uploadResult: UploadResult =
        await this.fileStorageService.uploadFile({
          buffer: data.buffer,
          originalName: data.originalName,
          mimeType: validationResult.detectedMimeType || data.mimeType,
          caseId: data.caseId,
          documentType: data.documentType,
        });

      // 5. Calculate processing time estimate
      const processingEstimate =
        await this.processingEstimator.estimateProcessingTime(
          uploadResult.size,
          validationResult.detectedMimeType || data.mimeType,
          data.originalName,
        );

      this.logger.log(
        `Processing estimate: ~${processingEstimate.estimatedDurationSeconds}s, queue position: ${processingEstimate.queuePosition}`,
      );

      // 6. Create document record in database with estimate
      const document = await this.prismaService.document.create({
        data: {
          filename: uploadResult.filename,
          originalName: data.originalName,
          mimeType: validationResult.detectedMimeType || data.mimeType,
          size: uploadResult.size,
          fileUrl: uploadResult.fileUrl,
          fileHash: uploadResult.fileHash,
          documentType: data.documentType,
          category: data.category,
          title: data.title || data.originalName,
          description: data.description,
          processingStatus: ProcessingStatus.PENDING,
          confidentialityLevel: data.confidentialityLevel || 'PUBLIC',
          caseId: data.caseId,
          createdBy: data.uploadedById,
          uploadedAt: new Date(),
          // Processing estimates
          estimatedCompletionAt: processingEstimate.estimatedCompletionAt,
          estimatedDurationSec: processingEstimate.estimatedDurationSeconds,
          queuePositionAtStart: processingEstimate.queuePosition,
          processingProgress: 0,
          processingStage: 'Queued',
          // Initialize upload status tracking
          openaiUploadStatus: 'PENDING',
          vectorStoreStatus: 'PENDING',
          uploadHealthStatus: 'HEALTHY', // Starts healthy, degrades if uploads fail
          requiresManualReview: false,
          openaiRetryCount: 0,
          vectorStoreRetryCount: 0,
          // Text extraction, OCR, and OpenAI upload will be performed by background queue
        },
        include: {
          case: {
            select: {
              id: true,
              caseNumber: true,
              title: true,
            },
          },
          creator: {
            select: {
              id: true,
              fullName: true,
              role: true,
            },
          },
        },
      });

      // 7. Create a pending CaseExtraction record immediately
      // This allows us to return an extraction ID right away
      const extraction = await this.prismaService.caseExtraction.create({
        data: {
          documentId: document.id,
          caseId: data.caseId,
          extractionStatus: 'PENDING',
          documentClassification: data.documentType,
          extractedAt: new Date(),
          // These fields will be populated when AI analysis completes
          rawText: null,
          extractedCaseNumber: null,
          court: null,
          jurisdiction: null,
          plaintiffs: Prisma.JsonNull,
          defendants: Prisma.JsonNull,
          advocates: Prisma.JsonNull,
          causeOfAction: null,
          factsInBrief: null,
          reliefSought: Prisma.JsonNull,
          claimAmount: null,
          legalIssues: Prisma.JsonNull,
          applicableLaws: Prisma.JsonNull,
          precedentsCited: Prisma.JsonNull,
          isUrgent: false,
          urgencyIndicators: Prisma.JsonNull,
          urgencyReason: null,
          confidenceScore: null,
        },
      });

      this.winstonLogger.info('Created pending case extraction', {
        extractionId: extraction.id,
        documentId: document.id,
        caseId: data.caseId,
        status: 'PENDING',
      });

      // 8. Log the document upload activity
      this.auditLogService.logUserAction(
        data.uploadedById,
        'DOCUMENT_UPLOADED',
        'Document',
        document.id,
        {
          caseId: data.caseId,
          documentType: data.documentType,
          originalName: data.originalName,
          fileSize: uploadResult.size,
          processingStatus: 'PENDING',
          extractionId: extraction.id,
        },
      );

      // 8. Update case last activity (if caseId provided)
      if (data.caseId) {
        await this.updateCaseLastActivity(data.caseId, data.uploadedById);
      }

      this.winstonLogger.info(
        'Document uploaded successfully - queued for background processing',
        {
          documentId: document.id,
          caseId: data.caseId,
          filename: uploadResult.filename,
          fileSize: uploadResult.size,
          uploadedBy: data.uploadedById,
          processingStatus: ProcessingStatus.PENDING,
        },
      );

      // 9. Queue document for background processing (text extraction, OCR, OpenAI upload, vector store, AI analysis)
      try {
        const job = await this.documentProcessingService.addDocumentToQueue({
          documentId: document.id,
          caseId: data.caseId,
          filename: uploadResult.filename,
          originalName: data.originalName,
          mimeType: document.mimeType,
          fileUrl: uploadResult.fileUrl,
          uploadedById: data.uploadedById,
        });

        // Store job ID on document for progress tracking
        await this.prismaService.document.update({
          where: { id: document.id },
          data: {
            processingJobId: job.id?.toString() || null,
          },
        });

        this.winstonLogger.info('Document queued for background processing', {
          documentId: document.id,
          caseId: data.caseId,
          jobId: job.id,
          estimatedDurationSec: processingEstimate.estimatedDurationSeconds,
          estimatedCompletionAt: processingEstimate.estimatedCompletionAt,
          queuePosition: processingEstimate.queuePosition,
          queuedOperations: [
            'text extraction',
            'OCR',
            'OpenAI upload',
            'vector store',
            'AI analysis',
          ],
        });
      } catch (queueError) {
        // Don't fail the upload if queueing fails - log and continue
        this.logger.warn(
          `Failed to queue document for processing: ${document.id}`,
          queueError.stack,
        );
        this.winstonLogger.warn('Document queuing failed', {
          documentId: document.id,
          error: queueError.message,
        });
      }

      // Return document with extraction ID
      return {
        ...document,
        extractionId: extraction.id,
      };
    } catch (error) {
      this.logger.error(
        `Document upload failed: ${error.message}`,
        error.stack,
      );
      this.winstonLogger.error('Document upload failed', {
        caseId: data.caseId,
        originalName: data.originalName,
        uploadedBy: data.uploadedById,
        error: error.message,
      });

      throw error;
    }
  }

  /**
   * Upload multiple documents with real-time streaming support
   * Documents are uploaded and immediately queued for processing
   * Returns document information with WebSocket room names for real-time updates
   */
  async uploadDocumentsWithStreaming(
    documentsData: UploadDocumentData[],
    currentUserId: string,
  ) {
    const uploadedDocuments: any[] = [];

    this.logger.log(
      `Uploading ${documentsData.length} documents with streaming support`,
    );

    // Upload all documents
    for (const data of documentsData) {
      try {
        const document = await this.uploadDocument(data);
        uploadedDocuments.push(document);
      } catch (error) {
        this.logger.error(
          `Failed to upload document ${data.originalName}: ${error.message}`,
        );
        // Continue with other documents even if one fails
      }
    }

    // All documents are now uploaded and queued for processing
    // The DocumentProcessor will emit WebSocket events as processing happens
    this.logger.log(
      `Successfully uploaded ${uploadedDocuments.length}/${documentsData.length} documents with streaming`,
    );

    return uploadedDocuments;
  }

  /**
   * Upload multiple documents
   */
  async uploadMultipleDocuments(
    files: Array<{
      buffer: Buffer;
      originalName: string;
      mimeType: string;
    }>,
    caseId: string | undefined,
    documentType: string,
    uploadedById: string,
    options?: {
      category?: string;
      confidentialityLevel?: string;
    },
  ) {
    const results: any[] = [];
    const errors: Array<{ filename: string; error: string }> = [];

    for (const file of files) {
      try {
        const result = await this.uploadDocument({
          buffer: file.buffer,
          originalName: file.originalName,
          mimeType: file.mimeType,
          caseId,
          documentType,
          category: options?.category,
          confidentialityLevel: options?.confidentialityLevel,
          uploadedById,
        });

        results.push(result);
      } catch (error) {
        errors.push({
          filename: file.originalName,
          error: error.message,
        });
      }
    }

    return {
      successful: results,
      failed: errors,
      totalProcessed: files.length,
      successCount: results.length,
      errorCount: errors.length,
    };
  }

  /**
   * Get document by ID with access control
   */
  async getDocument(documentId: string, userId: string) {
    const document = await this.prismaService.document.findUnique({
      where: { id: documentId },
      include: {
        case: {
          select: {
            id: true,
            caseNumber: true,
            title: true,
            judgeId: true,
            confidentialityLevel: true,
          },
        },
        creator: {
          select: {
            id: true,
            fullName: true,
            role: true,
          },
        },
      },
    });

    if (!document) {
      throw new NotFoundException('Document not found');
    }

    // Check access permissions
    await this.validateDocumentAccess(document, userId);

    return document;
  }

  /**
   * Get documents for a case with filtering and pagination
   */
  async getDocumentsByCase(
    caseId: string,
    userId: string,
    filters: DocumentSearchFilters = {},
    pagination: { page?: number; limit?: number } = {},
  ) {
    // Validate case access
    await this.validateCaseAccess(caseId, userId);

    const { page = 1, limit = 20 } = pagination;
    const skip = (page - 1) * limit;

    // Build where clause
    const where: Prisma.DocumentWhereInput = {
      caseId,
      ...(filters.documentType && { documentType: filters.documentType }),
      ...(filters.processingStatus && {
        processingStatus: filters.processingStatus,
      }),
      ...(filters.confidentialityLevel && {
        confidentialityLevel: filters.confidentialityLevel,
      }),
      ...(filters.createdBy && { createdBy: filters.createdBy }),
      ...(filters.category && { category: { contains: filters.category } }),
      ...(filters.fromDate && { uploadedAt: { gte: filters.fromDate } }),
      ...(filters.toDate && { uploadedAt: { lte: filters.toDate } }),
      ...(filters.search && {
        OR: [
          { originalName: { contains: filters.search } },
          { title: { contains: filters.search } },
          { description: { contains: filters.search } },
        ],
      }),
    };

    const [documents, total] = await Promise.all([
      this.prismaService.document.findMany({
        where,
        include: {
          creator: {
            select: {
              id: true,
              fullName: true,
              role: true,
            },
          },
        },
        orderBy: { uploadedAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prismaService.document.count({ where }),
    ]);

    return {
      documents,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Generate presigned URL for document access
   */
  async getDocumentDownloadUrl(
    documentId: string,
    userId: string,
    expiresIn: number = 3600,
  ) {
    const document = await this.getDocument(documentId, userId);

    const presignedUrl = await this.fileStorageService.getPresignedUrl(
      document.filename,
      expiresIn,
    );

    // Log document access
    this.auditLogService.logUserAction(
      userId,
      'DOCUMENT_ACCESSED',
      'Document',
      documentId,
      {
        caseId: document.caseId,
        filename: document.filename,
        accessMethod: 'download',
      },
    );

    return {
      downloadUrl: presignedUrl,
      expiresIn,
      document: {
        id: document.id,
        originalName: document.originalName,
        size: document.size,
        mimeType: document.mimeType,
      },
    };
  }

  /**
   * Delete document (soft delete with cleanup)
   */
  async deleteDocument(documentId: string, userId: string) {
    const document = await this.getDocument(documentId, userId);

    // Only allow deletion by uploader or admin/judge
    if (document.createdBy !== userId) {
      const user = await this.prismaService.user.findUnique({
        where: { id: userId },
        select: { role: true },
      });

      if (!user || !['ADMIN', 'JUDGE'].includes(user.role)) {
        throw new ForbiddenException(
          'You can only delete documents you uploaded',
        );
      }
    }

    // Delete from storage
    await this.fileStorageService.deleteFile(document.filename);

    // Delete from OpenAI if file was uploaded there
    if ((document as any).openaiFileId) {
      try {
        this.logger.log(
          `Deleting OpenAI file: ${(document as any).openaiFileId}`,
        );
        await this.openaiFileService.deleteFileFromOpenAI(
          (document as any).openaiFileId,
        );
        this.logger.log(
          `OpenAI file deleted successfully: ${(document as any).openaiFileId}`,
        );
      } catch (openaiError) {
        // Log but don't fail deletion - OpenAI file deletion is not critical
        this.logger.warn(
          `Failed to delete OpenAI file ${(document as any).openaiFileId}: ${openaiError.message}`,
          openaiError.stack,
        );
        this.winstonLogger.warn('OpenAI file deletion failed', {
          documentId,
          openaiFileId: (document as any).openaiFileId,
          error: openaiError.message,
        });
      }
    }

    // Delete from database
    await this.prismaService.document.delete({
      where: { id: documentId },
    });

    // Log deletion
    this.auditLogService.logUserAction(
      userId,
      'DOCUMENT_DELETED',
      'Document',
      documentId,
      {
        caseId: document.caseId,
        originalName: document.originalName,
        deletedBy: userId,
        openaiFileId: (document as any).openaiFileId || null,
      },
    );

    this.winstonLogger.info('Document deleted', {
      documentId,
      caseId: document.caseId,
      deletedBy: userId,
      openaiFileId: (document as any).openaiFileId || null,
    });

    return { message: 'Document deleted successfully' };
  }

  /**
   * Update document processing status
   */
  async updateProcessingStatus(
    documentId: string,
    status: ProcessingStatus,
    metadata?: any,
    error?: string,
  ) {
    const updateData: any = {
      processingStatus: status,
      ...(metadata && { metadata }),
      ...(error && { processingError: error }),
    };

    if (status === ProcessingStatus.COMPLETED) {
      updateData.processedAt = new Date();
    }

    const document = await this.prismaService.document.update({
      where: { id: documentId },
      data: updateData,
    });

    this.winstonLogger.info('Document processing status updated', {
      documentId,
      status,
      hasMetadata: !!metadata,
      hasError: !!error,
    });

    return document;
  }

  // Private helper methods

  private async validateCaseAccess(caseId: string, userId: string) {
    const caseData = await this.prismaService.case.findUnique({
      where: { id: caseId },
      select: {
        id: true,
        judgeId: true,
        createdBy: true,
        confidentialityLevel: true,
      },
    });

    if (!caseData) {
      throw new NotFoundException('Case not found');
    }

    const user = await this.prismaService.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });

    // Allow access for judges assigned to case, case creator, or admin
    const hasAccess =
      caseData.judgeId === userId ||
      caseData.createdBy === userId ||
      (user && ['ADMIN', 'REGISTRAR'].includes(user.role));

    if (!hasAccess) {
      throw new ForbiddenException('You do not have access to this case');
    }
  }

  private async validateDocumentAccess(document: any, userId: string) {
    const user = await this.prismaService.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });

    // Check confidentiality level access
    if (document.confidentialityLevel === 'CONFIDENTIAL') {
      const hasConfidentialAccess =
        document.case.judgeId === userId ||
        (user && ['ADMIN', 'JUDGE'].includes(user.role));

      if (!hasConfidentialAccess) {
        throw new ForbiddenException(
          'You do not have access to this confidential document',
        );
      }
    }
  }

  private async checkForDuplicateDocument(
    caseId: string,
    originalName: string,
    buffer: Buffer,
  ): Promise<boolean> {
    const fileHash = require('crypto')
      .createHash('sha256')
      .update(buffer)
      .digest('hex');

    const existingDocument = await this.prismaService.document.findFirst({
      where: {
        caseId,
        originalName,
        fileHash,
      },
    });

    return !!existingDocument;
  }

  private async updateCaseLastActivity(caseId: string, userId: string) {
    await this.prismaService.case.update({
      where: { id: caseId },
      data: {
        lastActivityDate: new Date(),
        updatedBy: userId,
      },
    });
  }

  /**
   * Get document processing queue statistics
   */
  async getProcessingQueueStats() {
    try {
      const queueStats = await this.documentProcessingService.getQueueStats();

      // Also get processing status counts from database
      const statusCounts = await this.prismaService.document.groupBy({
        by: ['processingStatus'],
        _count: {
          id: true,
        },
      });

      const statusMap = statusCounts.reduce(
        (acc, item) => {
          acc[item.processingStatus] = item._count.id;
          return acc;
        },
        {} as Record<string, number>,
      );

      return {
        queue: queueStats,
        database: {
          pending: statusMap[ProcessingStatus.PENDING] || 0,
          processing: statusMap[ProcessingStatus.PROCESSING] || 0,
          completed: statusMap[ProcessingStatus.COMPLETED] || 0,
          failed: statusMap[ProcessingStatus.FAILED] || 0,
        },
      };
    } catch (error) {
      this.logger.error('Failed to get processing queue stats', error.stack);
      return {
        queue: {
          waiting: 0,
          active: 0,
          completed: 0,
          failed: 0,
          total: 0,
        },
        database: {
          pending: 0,
          processing: 0,
          completed: 0,
          failed: 0,
        },
      };
    }
  }

  /**
   * Retry failed document processing
   */
  async retryDocumentProcessing(documentId: string, userId: string) {
    try {
      // Get the document
      const document = await this.getDocument(documentId, userId);

      if (document.processingStatus !== ProcessingStatus.FAILED) {
        throw new BadRequestException('Document is not in failed state');
      }

      // Reset status to pending
      await this.prismaService.document.update({
        where: { id: documentId },
        data: {
          processingStatus: ProcessingStatus.PENDING,
          processingError: null,
          processedAt: null,
        },
      });

      // Queue for processing again
      await this.documentProcessingService.addDocumentToQueue({
        documentId: document.id,
        caseId: document.caseId || undefined, // Convert null to undefined
        filename: document.filename,
        originalName: document.originalName,
        mimeType: document.mimeType,
        fileUrl: document.fileUrl,
        uploadedById: userId,
      });

      this.winstonLogger.info('Document requeued for processing', {
        documentId,
        userId,
      });

      return { message: 'Document queued for retry processing' };
    } catch (error) {
      this.logger.error(
        `Failed to retry document processing: ${documentId}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Assign or reassign a document to a case
   */
  async assignDocumentToCase(
    documentId: string,
    caseId: string,
    userId: string,
  ): Promise<void> {
    try {
      // Validate case access
      await this.validateCaseAccess(caseId, userId);

      // Update document's caseId
      const document = await this.prismaService.document.update({
        where: { id: documentId },
        data: {
          caseId,
          updatedBy: userId,
        },
      });

      // Add document to case vector store if it has an OpenAI file ID
      try {
        await this.addDocumentToCaseVectorStore(
          documentId,
          caseId,
          (document as any).openaiFileId,
        );
      } catch (vectorStoreError) {
        // Log but don't fail assignment - vector store integration is not critical
        this.logger.warn(
          `Failed to add document to vector store during assignment: ${vectorStoreError.message}`,
          vectorStoreError.stack,
        );
      }

      await this.updateCaseLastActivity(caseId, userId);

      this.winstonLogger.info('Document assigned to case', {
        documentId,
        caseId,
        userId,
      });
    } catch (error) {
      this.logger.error(
        `Failed to assign document to case: ${documentId} -> ${caseId}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Assign a document to a case (system-level, no user validation)
   * Used by AI extraction and other system processes
   */
  async assignDocumentToCaseSystem(
    documentId: string,
    caseId: string,
  ): Promise<void> {
    try {
      // Update document's caseId
      const document = await this.prismaService.document.update({
        where: { id: documentId },
        data: {
          caseId,
          updatedBy: 'system',
        },
      });

      // Add document to case vector store
      // IMPORTANT: Prefer text file ID for PDFs to avoid "file is empty" errors
      try {
        const fileIdForVectorStore =
          (document as any).openaiTextFileId || (document as any).openaiFileId;

        if (fileIdForVectorStore) {
          await this.addDocumentToCaseVectorStore(
            documentId,
            caseId,
            fileIdForVectorStore,
          );

          this.logger.log(
            `Document ${documentId} added to case vector store using ${(document as any).openaiTextFileId ? 'text file' : 'original file'}`,
          );
        } else {
          this.logger.debug(
            `Document ${documentId} has no OpenAI file - skipping vector store upload`,
          );
        }
      } catch (vectorStoreError) {
        // Log but don't fail assignment - vector store integration is not critical
        this.logger.warn(
          `Failed to add document to vector store during system assignment: ${vectorStoreError.message}`,
          vectorStoreError.stack,
        );
      }

      this.winstonLogger.info('Document assigned to case by system', {
        documentId,
        caseId,
        source: 'AI extraction',
      });
    } catch (error) {
      this.logger.error(
        `Failed to assign document to case (system): ${documentId} -> ${caseId}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Add document to case vector store if it has an OpenAI file ID
   * This is called when documents are assigned to cases
   */
  private async addDocumentToCaseVectorStore(
    documentId: string,
    caseId: string,
    openaiFileId?: string | null,
  ): Promise<void> {
    if (!openaiFileId) {
      this.logger.debug(
        `Document ${documentId} has no OpenAI file ID - skipping vector store addition`,
      );
      return;
    }

    try {
      this.logger.debug(
        `Adding document ${documentId} to case ${caseId} vector store`,
      );

      // Check if case already has a vector store and get case data
      const caseData = await this.prismaService.case.findUnique({
        where: { id: caseId },
        select: {
          id: true,
          caseNumber: true,
          title: true,
          type: true,
          vectorStoreId: true,
          assistantId: true,
        },
      });

      if (!caseData) {
        throw new Error(`Case ${caseId} not found`);
      }

      let vectorStoreId = caseData.vectorStoreId;

      // Create vector store if case doesn't have one
      if (!vectorStoreId) {
        try {
          this.logger.debug(`Creating new vector store for case ${caseId}`);

          const vectorStore = await this.vectorStoreService.createVectorStore({
            caseId: caseId,
            name: `Case Documents - ${caseData.caseNumber}`,
            expiresAfter: {
              anchor: 'last_active_at',
              days: 365, // Expire after 1 year of inactivity
            },
          });

          vectorStoreId = vectorStore.id;

          // Save vector store ID to case record
          await this.prismaService.case.update({
            where: { id: caseId },
            data: { vectorStoreId },
          });

          this.logger.log(
            `Created and saved vector store for case ${caseId}: ${vectorStoreId}`,
          );

          // Update assistant with vector store ID if assistant exists
          if (caseData.assistantId) {
            try {
              await this.assistantService.updateAssistantVectorStore(
                caseData.assistantId,
                vectorStoreId,
              );
              this.logger.log(
                `Updated assistant ${caseData.assistantId} with vector store ${vectorStoreId}`,
              );
            } catch (assistantUpdateError) {
              this.logger.warn(
                `Failed to update assistant with vector store: ${assistantUpdateError.message}`,
                assistantUpdateError.stack,
              );
            }
          }

          this.winstonLogger.info('Vector store created and linked to case', {
            caseId,
            vectorStoreId,
            assistantId: caseData.assistantId,
            assistantUpdated: !!caseData.assistantId,
          });
        } catch (vectorStoreError) {
          this.logger.error(
            `Failed to create vector store for case ${caseId}: ${vectorStoreError.message}`,
            vectorStoreError.stack,
          );
          return;
        }
      } else {
        this.logger.debug(
          `Using existing vector store for case ${caseId}: ${vectorStoreId}`,
        );
      }

      // Add the document file to the vector store with status tracking
      try {
        const vectorStoreFile =
          await this.vectorStoreService.uploadFileToVectorStore(
            vectorStoreId,
            openaiFileId,
          );

        this.logger.log(
          `Document ${documentId} added to vector store: ${vectorStoreFile.id}. Polling for completion...`,
        );

        // Update document with vector store file ID and initial status
        await this.prismaService.document.update({
          where: { id: documentId },
          data: {
            vectorStoreFileId: vectorStoreFile.id,
            vectorStoreStatus: vectorStoreFile.status,
            lastVectorStoreCheck: new Date(),
          },
        });

        // Poll for vector store file processing completion
        try {
          const finalStatus = await this.vectorStoreService.pollFileStatus(
            vectorStoreId,
            vectorStoreFile.id,
            20, // max 20 attempts
            3000, // 3 seconds between polls
          );

          // Update document with final status
          await this.prismaService.document.update({
            where: { id: documentId },
            data: {
              vectorStoreStatus: finalStatus.status,
              vectorStoreError: finalStatus.last_error
                ? `${finalStatus.last_error.code}: ${finalStatus.last_error.message}`
                : null,
              lastVectorStoreCheck: new Date(),
            },
          });

          if (finalStatus.status === 'completed') {
            this.logger.log(
              `Document ${documentId} successfully processed in vector store: ${vectorStoreFile.id}`,
            );

            this.winstonLogger.info(
              'Document added to case vector store successfully',
              {
                documentId,
                caseId,
                vectorStoreId,
                vectorStoreFileId: vectorStoreFile.id,
                openaiFileId,
                status: finalStatus.status,
                isNewVectorStore: !caseData.vectorStoreId,
              },
            );
          } else if (finalStatus.status === 'failed') {
            this.logger.error(
              `Vector store file processing failed for document ${documentId}`,
              {
                vectorStoreFileId: vectorStoreFile.id,
                error: finalStatus.last_error,
              },
            );

            this.winstonLogger.error('Vector store file processing failed', {
              documentId,
              caseId,
              vectorStoreId,
              vectorStoreFileId: vectorStoreFile.id,
              openaiFileId,
              errorCode: finalStatus.last_error?.code,
              errorMessage: finalStatus.last_error?.message,
            });

            // TODO: Queue for retry or notify admin
          }
        } catch (pollError) {
          this.logger.warn(
            `Failed to poll vector store file status: ${pollError.message}`,
          );
          // Document is still in vector store, just couldn't confirm status
        }
      } catch (uploadError) {
        this.logger.warn(
          `Failed to add document ${documentId} to vector store ${vectorStoreId}: ${uploadError.message}`,
          uploadError.stack,
        );

        // Update document with error
        await this.prismaService.document.update({
          where: { id: documentId },
          data: {
            vectorStoreStatus: 'failed',
            vectorStoreError: uploadError.message,
            lastVectorStoreCheck: new Date(),
            vectorStoreRetryCount: { increment: 1 },
          },
        });

        this.winstonLogger.warn('Failed to add document to vector store', {
          documentId,
          caseId,
          vectorStoreId,
          openaiFileId,
          error: uploadError.message,
        });
      }
    } catch (error) {
      this.logger.error(
        `Error in addDocumentToCaseVectorStore for document ${documentId}, case ${caseId}: ${error.message}`,
        error.stack,
      );
    }
  }

  /**
   * Get processing status for a document
   */
  async getProcessingStatus(
    documentId: string,
    userId: string,
  ): Promise<{
    documentId: string;
    jobId: string | null;
    status: ProcessingStatus;
    progress: number;
    currentStage: string | null;
    estimatedSecondsRemaining: number | null;
    estimatedCompletionAt: Date | null;
    queuePosition: number | null;
    processingDetails: {
      textExtracted: boolean;
      ocrCompleted: boolean;
      openaiUploadCompleted: boolean;
      vectorStoreCompleted: boolean;
      aiAnalysisCompleted: boolean;
    };
    error: string | null;
  }> {
    // Get document with processing status
    const document = await this.getDocument(documentId, userId);

    // Determine processing details based on document fields
    const processingDetails = {
      textExtracted: !!document.extractedText,
      ocrCompleted: !!document.ocrAttempted,
      openaiUploadCompleted: !!(document as any).openaiTextFileId || !!(document as any).openaiFileId,
      vectorStoreCompleted: (document as any).vectorStoreStatus === 'completed',
      aiAnalysisCompleted: !!document.summary || !!document.legalIssues,
    };

    // Calculate estimated seconds remaining
    let estimatedSecondsRemaining: number | null = null;
    if (
      document.processingStatus !== ProcessingStatus.COMPLETED &&
      document.processingStatus !== ProcessingStatus.FAILED &&
      (document as any).estimatedCompletionAt
    ) {
      const now = new Date();
      const estimatedCompletion = new Date((document as any).estimatedCompletionAt);
      estimatedSecondsRemaining = Math.max(
        0,
        Math.round((estimatedCompletion.getTime() - now.getTime()) / 1000),
      );
    }

    // Get queue position if job ID exists
    let queuePosition: number | null = null;
    if ((document as any).processingJobId && document.processingStatus === ProcessingStatus.PENDING) {
      try {
        const queueStats = await this.getProcessingQueueStats();
        queuePosition = queueStats.queue.waiting || 0;
      } catch {
        queuePosition = null;
      }
    }

    return {
      documentId: document.id,
      jobId: (document as any).processingJobId || null,
      status: document.processingStatus,
      progress: (document as any).processingProgress || 0,
      currentStage: (document as any).processingStage || null,
      estimatedSecondsRemaining,
      estimatedCompletionAt: (document as any).estimatedCompletionAt || null,
      queuePosition,
      processingDetails,
      error: document.processingError || null,
    };
  }
}
