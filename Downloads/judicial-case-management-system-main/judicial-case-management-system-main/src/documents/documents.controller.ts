import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  UseInterceptors,
  UploadedFiles,
  HttpCode,
  HttpStatus,
  ParseFilePipeBuilder,
  MaxFileSizeValidator,
  FileTypeValidator,
  BadRequestException,
  Inject,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { ParseCuidPipe } from '../common/pipes/parse-cuid.pipe';
import { DocumentsService } from './documents.service';
import { DocumentTypeDetectionService } from './services/document-type-detection.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { UserRole } from '@prisma/client';
import { WINSTON_MODULE_PROVIDER } from 'nest-winston';
import { Logger as WinstonLogger } from 'winston';
import {
  multipleFilesUploadConfig,
  handleMulterError,
} from './config/multer.config';
import {
  UnifiedUploadDocumentDto,
  DocumentSearchQueryDto,
  UpdateDocumentDto,
  DocumentDetailResponseDto,
  DocumentsListResponseDto,
  UnifiedUploadResponseDto,
  DocumentDownloadResponseDto,
  DocumentDownloadQueryDto,
  DocumentTypeDetectionDto,
  DocumentTypeDetectionResponseDto,
} from './dto/document.dto';

@Controller('documents')
@UseGuards(JwtAuthGuard, RolesGuard)
export class DocumentsController {
  constructor(
    private readonly documentsService: DocumentsService,
    private readonly documentTypeDetectionService: DocumentTypeDetectionService,
    @Inject(WINSTON_MODULE_PROVIDER)
    private readonly winstonLogger: WinstonLogger,
  ) {}

  @Post('upload')
  @Roles(UserRole.JUDGE, UserRole.REGISTRAR, UserRole.CLERK, UserRole.ADMIN)
  @UseInterceptors(FilesInterceptor('files', 10, multipleFilesUploadConfig))
  @Throttle({ default: { limit: 20, ttl: 60000 } }) // 20 uploads per minute
  @HttpCode(HttpStatus.CREATED)
  async uploadDocuments(
    @UploadedFiles(
      new ParseFilePipeBuilder()
        .addValidator(new MaxFileSizeValidator({ maxSize: 50 * 1024 * 1024 })) // 50MB per file
        .build({
          exceptionFactory: (error) => handleMulterError(error),
          fileIsRequired: false, // Allow empty array to provide custom validation
        }),
    )
    files: any[],
    @Body() uploadDto: UnifiedUploadDocumentDto,
    @CurrentUser('id') currentUserId: string,
  ): Promise<UnifiedUploadResponseDto> {
    try {
      // Validate files array
      if (!files || files.length === 0) {
        throw new BadRequestException('At least one file must be provided');
      }

      if (files.length > 10) {
        throw new BadRequestException('Maximum 10 files allowed per upload');
      }

      if (files.length === 1) {
        // Single file upload
        const file = files[0];

        this.winstonLogger.info('Uploading document (AI detection queued)', {
          originalName: file.originalname,
          mimeType: file.mimetype,
        });

        // Upload document immediately with OTHER type (will be detected in background)
        const result = await this.documentsService.uploadDocument({
          buffer: file.buffer,
          originalName: file.originalname,
          mimeType: file.mimetype,
          caseId: uploadDto.caseId,
          documentType: 'OTHER', // Temporary type, will be detected in queue
          category: undefined,
          title: file.originalname,
          description: 'Document type detection pending...',
          confidentialityLevel: 'PUBLIC', // Default, will be updated after detection
          uploadedById: currentUserId,
        });

        return {
          document: result,
          isBulkUpload: false,
          detectionDetails: {
            documentType: 'OTHER',
            confidence: 0,
            reasoning:
              'Document uploaded successfully. AI analysis and type detection will be performed in the background.',
            suggestedCategory: undefined,
          },
        };
      } else {
        // Multiple files upload - detect each file type individually
        const results: any[] = [];
        const errors: Array<{ filename: string; error: string }> = [];

        this.winstonLogger.info(
          'Processing multiple files with individual AI detection',
          {
            fileCount: files.length,
          },
        );

        // Process each file - upload immediately, detect type in background
        for (const file of files) {
          try {
            this.winstonLogger.info('Uploading file (AI detection queued)', {
              filename: file.originalname,
              mimeType: file.mimetype,
            });

            // Upload file with temporary type (will be detected in background queue)
            const result = await this.documentsService.uploadDocument({
              buffer: file.buffer,
              originalName: file.originalname,
              mimeType: file.mimetype,
              caseId: uploadDto.caseId,
              documentType: 'OTHER', // Temporary type
              category: undefined,
              title: file.originalname,
              description: 'Document type detection pending...',
              confidentialityLevel: 'PUBLIC', // Default
              uploadedById: currentUserId,
            });

            results.push(result);
          } catch (error) {
            this.winstonLogger.error('Failed to process file in bulk upload', {
              filename: file.originalname,
              error: error.message,
            });
            errors.push({
              filename: file.originalname,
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
          isBulkUpload: true,
        };
      }
    } catch (error) {
      handleMulterError(error);
    }
  }

  @Post('upload-with-streaming')
  @Roles(UserRole.JUDGE, UserRole.REGISTRAR, UserRole.CLERK, UserRole.ADMIN)
  @UseInterceptors(FilesInterceptor('files', 10, multipleFilesUploadConfig))
  @Throttle({ default: { limit: 15, ttl: 60000 } }) // 15 streaming uploads per minute
  @HttpCode(HttpStatus.CREATED)
  async uploadDocumentsWithStreaming(
    @UploadedFiles(
      new ParseFilePipeBuilder()
        .addValidator(new MaxFileSizeValidator({ maxSize: 50 * 1024 * 1024 })) // 50MB per file
        .build({
          exceptionFactory: (error) => handleMulterError(error),
          fileIsRequired: false,
        }),
    )
    files: any[],
    @Body() uploadDto: UnifiedUploadDocumentDto,
    @CurrentUser('id') currentUserId: string,
  ) {
    try {
      // Validate files array
      if (!files || files.length === 0) {
        throw new BadRequestException('At least one file must be provided');
      }

      if (files.length > 10) {
        throw new BadRequestException('Maximum 10 files allowed per upload');
      }

      this.winstonLogger.info('Uploading documents with streaming', {
        fileCount: files.length,
        caseId: uploadDto.caseId,
      });

      // Upload all documents and start processing
      const uploadedDocuments =
        await this.documentsService.uploadDocumentsWithStreaming(
          files.map((file) => ({
            buffer: file.buffer,
            originalName: file.originalname,
            mimeType: file.mimetype,
            caseId: uploadDto.caseId,
            documentType: 'OTHER',
            category: undefined,
            title: file.originalname,
            description: 'Processing...',
            confidentialityLevel: 'PUBLIC',
            uploadedById: currentUserId,
          })),
          currentUserId,
        );

      // Return document IDs and WebSocket room info
      return {
        success: true,
        documents: uploadedDocuments.map((doc) => ({
          id: doc.id,
          name: doc.name,
          originalName: doc.originalName,
          mimeType: doc.mimeType,
          size: doc.size,
          fileUrl: doc.fileUrl,
          processingStatus: doc.processingStatus,
          processingJobId: doc.processingJobId,
          estimatedDurationSec: doc.estimatedDurationSec,
          roomName: `document:${doc.id}`,
        })),
        caseRoomName: uploadDto.caseId ? `case:${uploadDto.caseId}` : undefined,
        totalDocuments: uploadedDocuments.length,
        message:
          'Documents uploaded successfully. Connect to WebSocket for real-time processing updates.',
      };
    } catch (error) {
      this.winstonLogger.error('Upload with streaming failed', {
        error: error.message,
        stack: error.stack,
      });
      handleMulterError(error);
    }
  }

  @Post('detect-type')
  @Roles(
    UserRole.JUDGE,
    UserRole.REGISTRAR,
    UserRole.CLERK,
    UserRole.ADMIN,
    UserRole.ADVOCATE,
  )
  @Throttle({ default: { limit: 30, ttl: 60000 } }) // 30 detections per minute
  async detectDocumentType(
    @Body() detectionDto: DocumentTypeDetectionDto,
  ): Promise<DocumentTypeDetectionResponseDto> {
    return this.documentTypeDetectionService.detectDocumentTypeFromText(
      detectionDto.documentText,
      detectionDto.filename,
    );
  }

  @Get()
  @Roles(
    UserRole.JUDGE,
    UserRole.REGISTRAR,
    UserRole.CLERK,
    UserRole.ADMIN,
    UserRole.ADVOCATE,
  )
  async findDocuments(
    @Query() query: DocumentSearchQueryDto,
    @CurrentUser('id') currentUserId: string,
  ): Promise<DocumentsListResponseDto> {
    const filters = {
      caseId: query.caseId,
      documentType: query.documentType,
      processingStatus: query.processingStatus,
      confidentialityLevel: query.confidentialityLevel,
      createdBy: query.createdBy,
      category: query.category,
      fromDate: query.fromDate ? new Date(query.fromDate) : undefined,
      toDate: query.toDate ? new Date(query.toDate) : undefined,
      search: query.search,
    };

    const pagination = {
      page: query.page || 1,
      limit: query.limit || 20,
    };

    if (!query.caseId) {
      throw new BadRequestException('Case ID is required');
    }

    return this.documentsService.getDocumentsByCase(
      query.caseId,
      currentUserId,
      filters,
      pagination,
    );
  }

  @Get(':id')
  @Roles(
    UserRole.JUDGE,
    UserRole.REGISTRAR,
    UserRole.CLERK,
    UserRole.ADMIN,
    UserRole.ADVOCATE,
  )
  async findDocument(
    @Param('id', ParseCuidPipe) documentId: string,
    @CurrentUser('id') currentUserId: string,
  ): Promise<DocumentDetailResponseDto> {
    return this.documentsService.getDocument(documentId, currentUserId);
  }

  @Get(':id/download')
  @Roles(
    UserRole.JUDGE,
    UserRole.REGISTRAR,
    UserRole.CLERK,
    UserRole.ADMIN,
    UserRole.ADVOCATE,
  )
  @Throttle({ default: { limit: 50, ttl: 60000 } }) // 50 downloads per minute
  async getDocumentDownloadUrl(
    @Param('id', ParseCuidPipe) documentId: string,
    @Query() query: DocumentDownloadQueryDto,
    @CurrentUser('id') currentUserId: string,
  ): Promise<DocumentDownloadResponseDto> {
    return this.documentsService.getDocumentDownloadUrl(
      documentId,
      currentUserId,
      query.expiresIn || 3600, // Default 1 hour
    );
  }

  @Put(':id')
  @Roles(UserRole.JUDGE, UserRole.REGISTRAR, UserRole.CLERK, UserRole.ADMIN)
  async updateDocument(
    @Param('id', ParseCuidPipe) documentId: string,
    @Body() _updateDto: UpdateDocumentDto,
    @CurrentUser('id') currentUserId: string,
  ): Promise<DocumentDetailResponseDto> {
    // Get the document first to validate access
    const document = await this.documentsService.getDocument(
      documentId,
      currentUserId,
    );

    // For now, we'll implement a basic update - in future this could be enhanced
    // to update only metadata without changing the file
    return document;
  }

  @Delete(':id')
  @Roles(UserRole.JUDGE, UserRole.REGISTRAR, UserRole.ADMIN)
  @Throttle({ default: { limit: 10, ttl: 60000 } }) // 10 deletions per minute
  async deleteDocument(
    @Param('id', ParseCuidPipe) documentId: string,
    @CurrentUser('id') currentUserId: string,
  ): Promise<{ message: string }> {
    return this.documentsService.deleteDocument(documentId, currentUserId);
  }

  @Get('processing/stats')
  @Roles(UserRole.JUDGE, UserRole.REGISTRAR, UserRole.ADMIN)
  async getProcessingStats(): Promise<any> {
    return this.documentsService.getProcessingQueueStats();
  }

  @Post(':id/processing/retry')
  @Roles(UserRole.JUDGE, UserRole.REGISTRAR, UserRole.ADMIN)
  @Throttle({ default: { limit: 5, ttl: 60000 } }) // 5 retries per minute
  async retryDocumentProcessing(
    @Param('id', ParseCuidPipe) documentId: string,
    @CurrentUser('id') currentUserId: string,
  ): Promise<{ message: string }> {
    return this.documentsService.retryDocumentProcessing(
      documentId,
      currentUserId,
    );
  }

  @Get(':id/processing/status')
  @Roles(
    UserRole.JUDGE,
    UserRole.REGISTRAR,
    UserRole.CLERK,
    UserRole.ADMIN,
    UserRole.ADVOCATE,
  )
  @Throttle({ default: { limit: 60, ttl: 60000 } }) // 60 status checks per minute (for polling)
  async getProcessingStatus(
    @Param('id', ParseCuidPipe) documentId: string,
    @CurrentUser('id') currentUserId: string,
  ): Promise<any> {
    return this.documentsService.getProcessingStatus(documentId, currentUserId);
  }

  /**
   * Determine confidentiality level based on document type
   * Uses pattern matching to handle dynamic document type names
   */
  private determineConfidentialityLevel(documentType: string): string {
    if (!documentType) {
      return 'RESTRICTED'; // Default for unknown types
    }

    // Normalize for case-insensitive matching
    const normalizedType = documentType.toLowerCase();

    // Sensitive document types that should be confidential
    const confidentialPatterns = [
      'affidavit',
      'witness',
      'expert report',
      'ex parte',
      'urgency',
      'confidential',
      'privileged',
    ];

    // Public document types
    const publicPatterns = [
      'ruling',
      'judgment',
      'decree',
      'order',
      'case summary',
      'public',
    ];

    // Check if document type contains any confidential patterns
    if (
      confidentialPatterns.some((pattern) => normalizedType.includes(pattern))
    ) {
      return 'CONFIDENTIAL';
    }

    // Check if document type contains any public patterns
    if (publicPatterns.some((pattern) => normalizedType.includes(pattern))) {
      return 'PUBLIC';
    }

    // Default to RESTRICTED for most case documents
    return 'RESTRICTED';
  }
}
