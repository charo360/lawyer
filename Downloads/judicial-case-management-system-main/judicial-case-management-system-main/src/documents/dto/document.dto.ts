import {
  IsString,
  IsEnum,
  IsOptional,
  IsUUID,
  IsDateString,
  IsNumber,
  IsBoolean,
  IsArray,
  IsObject,
  MinLength,
  MaxLength,
  Min,
  Max,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { ProcessingStatus } from '@prisma/client';

// Minimal upload DTO - AI will auto-detect everything
export class UnifiedUploadDocumentDto {
  @IsOptional()
  @IsString({ message: 'Case ID must be a string' })
  @Transform(({ value }) => (value === '' ? undefined : value))
  caseId?: string; // Optional - if not provided, AI will analyze document and may create a new case
}

export class DocumentSearchQueryDto {
  @IsOptional()
  @IsString({ message: 'Case ID must be a string' })
  caseId?: string;

  @IsOptional()
  @IsString({ message: 'Document type must be a string' })
  documentType?: string;

  @IsOptional()
  @IsEnum(ProcessingStatus, { message: 'Invalid processing status' })
  processingStatus?: ProcessingStatus;

  @IsOptional()
  @IsString({ message: 'Confidentiality level must be a string' })
  confidentialityLevel?: string;

  @IsOptional()
  @IsUUID(4, { message: 'Created by must be a valid UUID' })
  createdBy?: string;

  @IsOptional()
  @IsString({ message: 'Category must be a string' })
  category?: string;

  @IsOptional()
  @IsDateString({}, { message: 'From date must be a valid date' })
  fromDate?: string;

  @IsOptional()
  @IsDateString({}, { message: 'To date must be a valid date' })
  toDate?: string;

  @IsOptional()
  @IsString({ message: 'Search term must be a string' })
  @MinLength(2, { message: 'Search term must be at least 2 characters' })
  @MaxLength(100, { message: 'Search term must not exceed 100 characters' })
  @Transform(({ value }) => value?.trim())
  search?: string;

  @IsOptional()
  @IsNumber({}, { message: 'Page must be a number' })
  @Min(1, { message: 'Page must be at least 1' })
  @Transform(({ value }) => parseInt(value, 10))
  page?: number;

  @IsOptional()
  @IsNumber({}, { message: 'Limit must be a number' })
  @Min(1, { message: 'Limit must be at least 1' })
  @Max(100, { message: 'Limit must not exceed 100' })
  @Transform(({ value }) => parseInt(value, 10))
  limit?: number;
}

export class UpdateDocumentDto {
  @IsOptional()
  @IsString({ message: 'Title must be a string' })
  @MaxLength(255, { message: 'Title must not exceed 255 characters' })
  @Transform(({ value }) => value?.trim())
  title?: string;

  @IsOptional()
  @IsString({ message: 'Description must be a string' })
  @MaxLength(1000, { message: 'Description must not exceed 1000 characters' })
  @Transform(({ value }) => value?.trim())
  description?: string;

  @IsOptional()
  @IsString({ message: 'Category must be a string' })
  @MaxLength(100, { message: 'Category must not exceed 100 characters' })
  @Transform(({ value }) => value?.trim())
  category?: string;

  @IsOptional()
  @IsString({ message: 'Confidentiality level must be a string' })
  @Transform(({ value }) => value?.toUpperCase())
  confidentialityLevel?: string;
}

export class DocumentResponseDto {
  id: string;
  filename: string;
  originalName: string;
  mimeType: string;
  size: number;
  fileUrl: string;
  fileHash?: string | null;
  documentType: string;
  category?: string | null;
  title?: string | null;
  description?: string | null;
  processingStatus: ProcessingStatus;
  processingError?: string | null;
  extractedText?: string | null;
  textConfidence?: number | null;
  language?: string | null;
  pageCount?: number | null;
  summary?: string | null;
  keyPoints?: any | null;
  legalIssues?: any | null;
  parties?: any | null;
  dates?: any | null;
  amounts?: any | null;
  citations?: any | null;
  metadata?: any | null;
  searchableText?: string | null;
  keywords?: any | null;
  sentiment?: string | null;
  complexity?: number | null;
  version: number;
  parentDocumentId?: string | null;
  isCurrentVersion: boolean;
  confidentialityLevel: string;
  isEncrypted: boolean;
  accessRestrictions?: any | null;
  caseId?: string | null; // Nullable for orphaned documents
  uploadedAt: Date;
  processedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
  createdBy?: string | null;
  extractionId?: string; // AI extraction ID for case creation
}

export class DocumentDetailResponseDto extends DocumentResponseDto {
  case?: {
    id: string;
    caseNumber: string;
    title: string;
    judgeId?: string | null;
    confidentialityLevel?: string;
  } | null;
  creator?: {
    id: string;
    fullName: string;
    role: string;
  } | null;
}

export class DocumentsListResponseDto {
  documents: DocumentDetailResponseDto[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    pages: number;
  };
}

export class UnifiedUploadResponseDto {
  // For single file upload (when files.length === 1)
  document?: DocumentDetailResponseDto;

  // For multiple file upload (when files.length > 1)
  successful?: DocumentResponseDto[];
  failed?: Array<{
    filename: string;
    error: string;
  }>;
  totalProcessed?: number;
  successCount?: number;
  errorCount?: number;

  // Indicates whether this was a single or bulk upload
  isBulkUpload: boolean;

  // AI detection details (added for transparency)
  detectionDetails?: {
    documentType: string;
    confidence: number;
    reasoning?: string;
    suggestedCategory?: string;
  };
}

// Keep the old DTO for backward compatibility
export class BulkUploadResponseDto {
  successful: DocumentResponseDto[];
  failed: Array<{
    filename: string;
    error: string;
  }>;
  totalProcessed: number;
  successCount: number;
  errorCount: number;
}

export class DocumentDownloadResponseDto {
  downloadUrl: string;
  expiresIn: number;
  document: {
    id: string;
    originalName: string;
    size: number;
    mimeType: string;
  };
}

export class DocumentStatsResponseDto {
  totalDocuments: number;
  documentsByType: Record<string, number>;
  documentsByStatus: Record<ProcessingStatus, number>;
  totalStorage: number;
  averageFileSize: number;
  recentUploads: number;
  processingQueue: number;
}

export class DocumentValidationConfigDto {
  allowedMimeTypes: string[];
  allowedExtensions: string[];
  maxFileSize: number;
  minFileSize: number;
}

// Request validation for presigned URLs
export class DocumentDownloadQueryDto {
  @IsOptional()
  @IsNumber({}, { message: 'Expires in must be a number' })
  @Min(300, { message: 'Minimum expiration time is 5 minutes (300 seconds)' })
  @Max(86400, {
    message: 'Maximum expiration time is 24 hours (86400 seconds)',
  })
  @Transform(({ value }) => parseInt(value, 10))
  expiresIn?: number;
}

// AI Document Type Detection DTOs
export class DocumentTypeDetectionDto {
  @IsString({ message: 'Document text must be a string' })
  @MinLength(10, { message: 'Document text must be at least 10 characters' })
  @MaxLength(50000, {
    message: 'Document text must not exceed 50000 characters',
  })
  documentText: string;

  @IsOptional()
  @IsString({ message: 'Filename must be a string' })
  @MaxLength(255, { message: 'Filename must not exceed 255 characters' })
  filename?: string;
}

export class DocumentTypeDetectionResponseDto {
  documentType: string;
  confidence: number;
  reasoning?: string;
  suggestedCategory?: string;
  alternativeTypes?: Array<{
    documentType: string;
    confidence: number;
  }>;
}

// Processing Status and Estimation DTOs
export class ProcessingEstimateDto {
  estimatedDurationSeconds: number;
  estimatedCompletionAt: Date;
  queuePosition: number;
  factors: {
    baseProcessingTime: number;
    ocrTime: number;
    queueWaitTime: number;
    needsOCR: boolean;
    estimatedPages: number;
  };
}

export class ProcessingStatusResponseDto {
  documentId: string;
  jobId: string | null;
  status: ProcessingStatus;
  progress: number; // 0-100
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
}

export class QueueStatusResponseDto {
  waiting: number;
  active: number;
  completed: number;
  failed: number;
  total: number;
  averageProcessingTimeSeconds: number;
  estimatedQueueClearTimeSeconds: number;
}
