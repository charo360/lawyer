import {
  IsString,
  IsEnum,
  IsOptional,
  IsArray,
  IsObject,
  IsBoolean,
  IsNumber,
  IsDateString,
  IsNotEmpty,
  MaxLength,
  MinLength,
  Min,
  Max,
  ArrayNotEmpty,
} from 'class-validator';
import { Transform } from 'class-transformer';
import {
  DocumentGenerationType,
  DocumentGenerationStatus,
  TemplateType,
  GenerationTriggerType,
  UserRole,
} from '@prisma/client';

// =====================================
// DOCUMENT GENERATION DTOs
// =====================================

export class CreateDocumentGenerationDto {
  @IsString()
  @IsNotEmpty({ message: 'Case ID is required' })
  caseId: string;

  @IsEnum(DocumentGenerationType)
  @IsNotEmpty({ message: 'Document type is required' })
  documentType: DocumentGenerationType;

  @IsOptional()
  @IsString()
  templateId?: string;

  @IsEnum(GenerationTriggerType)
  @IsOptional()
  triggerType?: GenerationTriggerType = GenerationTriggerType.MANUAL;

  @IsOptional()
  @IsObject()
  triggerContext?: any;

  @IsOptional()
  @IsString()
  @MaxLength(1000, { message: 'Custom prompt must not exceed 1000 characters' })
  customPrompt?: string;

  @IsOptional()
  @IsString({ message: 'Priority must be a string' })
  @Transform(({ value }) => value?.toUpperCase())
  priority?: string = 'NORMAL';

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  reviewers?: string[];

  @IsOptional()
  @IsBoolean()
  autoAssignReviewer?: boolean = false;

  @IsOptional()
  @IsDateString({}, { message: 'Scheduled for must be a valid date' })
  scheduledFor?: string;
}

export class IntelligentDocumentGenerationDto {
  @IsString()
  @IsNotEmpty({ message: 'Case ID is required' })
  caseId: string;

  @IsOptional()
  @IsEnum(DocumentGenerationType)
  documentType?: DocumentGenerationType;

  @IsOptional()
  @IsString()
  @MaxLength(2000, { message: 'User intent must not exceed 2000 characters' })
  userIntent?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000, { message: 'Custom document description must not exceed 2000 characters' })
  customDocumentDescription?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000, { message: 'Custom instructions must not exceed 1000 characters' })
  customInstructions?: string;

  @IsOptional()
  @IsString({ message: 'Urgency must be a string' })
  @Transform(({ value }) => value?.toUpperCase())
  urgency?: 'LOW' | 'NORMAL' | 'HIGH' = 'NORMAL';

  @IsOptional()
  @IsBoolean()
  isCustomDocument?: boolean = false;
}

export class UpdateGeneratedDocumentDto {
  @IsOptional()
  @IsString()
  @MinLength(10, { message: 'Title must be at least 10 characters long' })
  @MaxLength(500, { message: 'Title must not exceed 500 characters' })
  title?: string;

  @IsOptional()
  @IsString()
  @MinLength(50, { message: 'Content must be at least 50 characters long' })
  content?: string;

  @IsOptional()
  @IsEnum(DocumentGenerationStatus)
  status?: DocumentGenerationStatus;

  @IsOptional()
  @IsString()
  @MaxLength(2000, { message: 'Review notes must not exceed 2000 characters' })
  reviewNotes?: string;

  @IsOptional()
  @IsString()
  currentReviewer?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  reviewers?: string[];

  @IsOptional()
  @IsObject()
  citationsIncluded?: any;

  @IsOptional()
  @IsObject()
  precedentsUsed?: any;

  @IsOptional()
  @IsObject()
  legalIssues?: any;
}

export class ReviewDocumentDto {
  @IsEnum(DocumentGenerationStatus)
  @IsNotEmpty({ message: 'Status is required for review' })
  status: DocumentGenerationStatus;

  @IsString()
  @IsNotEmpty({ message: 'Review notes are required' })
  @MaxLength(2000, { message: 'Review notes must not exceed 2000 characters' })
  reviewNotes: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000, {
    message: 'Rejection reason must not exceed 1000 characters',
  })
  rejectionReason?: string;
}

export class BulkGenerateDocumentsDto {
  @IsArray()
  @ArrayNotEmpty({ message: 'Case IDs array cannot be empty' })
  @IsString({ each: true, message: 'Each case ID must be a string' })
  caseIds: string[];

  @IsEnum(DocumentGenerationType)
  @IsNotEmpty({ message: 'Document type is required' })
  documentType: DocumentGenerationType;

  @IsOptional()
  @IsString()
  templateId?: string;

  @IsOptional()
  @IsString()
  @Transform(({ value }) => value?.toUpperCase())
  priority?: string = 'NORMAL';

  @IsOptional()
  @IsBoolean()
  autoAssignReviewer?: boolean = false;
}

// =====================================
// TEMPLATE MANAGEMENT DTOs
// =====================================

export class CreateTemplateDto {
  @IsString()
  @IsNotEmpty({ message: 'Template name is required' })
  @MinLength(5, { message: 'Template name must be at least 5 characters long' })
  @MaxLength(200, { message: 'Template name must not exceed 200 characters' })
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000, { message: 'Description must not exceed 1000 characters' })
  description?: string;

  @IsEnum(TemplateType)
  @IsNotEmpty({ message: 'Template type is required' })
  type: TemplateType;

  @IsEnum(DocumentGenerationType)
  @IsNotEmpty({ message: 'Document type is required' })
  documentType: DocumentGenerationType;

  @IsString()
  @IsNotEmpty({ message: 'Court level is required' })
  @Transform(({ value }) => value?.toUpperCase())
  courtLevel: string;

  @IsOptional()
  @IsString()
  @Transform(({ value }) => value?.trim())
  jurisdiction?: string;

  @IsOptional()
  @IsString()
  @Transform(({ value }) => value?.toUpperCase())
  language?: string = 'EN';

  @IsString()
  @IsNotEmpty({ message: 'Template content is required' })
  @MinLength(100, {
    message: 'Template content must be at least 100 characters long',
  })
  templateContent: string;

  @IsObject()
  @IsNotEmpty({ message: 'Variables configuration is required' })
  variables: any;

  @IsOptional()
  @IsObject()
  formatting?: any;

  @IsObject()
  @IsNotEmpty({ message: 'Required fields configuration is required' })
  requiredFields: any;

  @IsOptional()
  @IsObject()
  legalCitations?: any;

  @IsOptional()
  @IsObject()
  precedents?: any;

  @IsOptional()
  @IsString()
  version?: string = '1.0';

  @IsOptional()
  @IsBoolean()
  isActive?: boolean = true;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean = false;
}

export class UpdateTemplateDto {
  @IsOptional()
  @IsString()
  @MinLength(5, { message: 'Template name must be at least 5 characters long' })
  @MaxLength(200, { message: 'Template name must not exceed 200 characters' })
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000, { message: 'Description must not exceed 1000 characters' })
  description?: string;

  @IsOptional()
  @IsEnum(TemplateType)
  type?: TemplateType;

  @IsOptional()
  @IsEnum(DocumentGenerationType)
  documentType?: DocumentGenerationType;

  @IsOptional()
  @IsString()
  @Transform(({ value }) => value?.toUpperCase())
  courtLevel?: string;

  @IsOptional()
  @IsString()
  @Transform(({ value }) => value?.trim())
  jurisdiction?: string;

  @IsOptional()
  @IsString()
  @Transform(({ value }) => value?.toUpperCase())
  language?: string;

  @IsOptional()
  @IsString()
  @MinLength(100, {
    message: 'Template content must be at least 100 characters long',
  })
  templateContent?: string;

  @IsOptional()
  @IsObject()
  variables?: any;

  @IsOptional()
  @IsObject()
  formatting?: any;

  @IsOptional()
  @IsObject()
  requiredFields?: any;

  @IsOptional()
  @IsObject()
  legalCitations?: any;

  @IsOptional()
  @IsObject()
  precedents?: any;

  @IsOptional()
  @IsString()
  version?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}

// =====================================
// WORKFLOW TRIGGER DTOs
// =====================================

export class CreateWorkflowTriggerDto {
  @IsString()
  @IsNotEmpty({ message: 'Trigger name is required' })
  @MinLength(5, { message: 'Trigger name must be at least 5 characters long' })
  @MaxLength(200, { message: 'Trigger name must not exceed 200 characters' })
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000, { message: 'Description must not exceed 1000 characters' })
  description?: string;

  @IsEnum(GenerationTriggerType)
  @IsNotEmpty({ message: 'Trigger type is required' })
  triggerType: GenerationTriggerType;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean = true;

  @IsOptional()
  @IsArray()
  documentTypes?: string[];

  @IsOptional()
  @IsArray()
  caseStatuses?: string[];

  @IsOptional()
  @IsArray()
  workflowStages?: string[];

  @IsObject()
  @IsNotEmpty({ message: 'Trigger conditions are required' })
  conditions: any;

  @IsEnum(DocumentGenerationType)
  @IsNotEmpty({ message: 'Target document type is required' })
  targetDocumentType: DocumentGenerationType;

  @IsOptional()
  @IsString()
  templateId?: string;

  @IsOptional()
  @IsString()
  @Transform(({ value }) => value?.toUpperCase())
  priority?: string = 'NORMAL';

  @IsOptional()
  @IsBoolean()
  autoGenerate?: boolean = false;

  @IsOptional()
  @IsBoolean()
  requiresReview?: boolean = true;

  @IsOptional()
  @IsBoolean()
  autoAssignReviewer?: boolean = false;

  @IsOptional()
  @IsEnum(UserRole)
  reviewerRole?: UserRole;

  @IsOptional()
  @IsArray()
  courtLevels?: string[];

  @IsOptional()
  @IsArray()
  jurisdictions?: string[];

  @IsOptional()
  @IsArray()
  caseTypes?: string[];

  @IsOptional()
  @IsNumber()
  @Min(0, { message: 'Delay minutes cannot be negative' })
  @Max(10080, {
    message: 'Delay minutes cannot exceed one week (10080 minutes)',
  })
  delayMinutes?: number;

  @IsOptional()
  @IsNumber()
  @Min(1, { message: 'Deadline days must be at least 1' })
  @Max(365, { message: 'Deadline days cannot exceed one year' })
  deadlineDays?: number;
}

export class UpdateWorkflowTriggerDto {
  @IsOptional()
  @IsString()
  @MinLength(5, { message: 'Trigger name must be at least 5 characters long' })
  @MaxLength(200, { message: 'Trigger name must not exceed 200 characters' })
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000, { message: 'Description must not exceed 1000 characters' })
  description?: string;

  @IsOptional()
  @IsEnum(GenerationTriggerType)
  triggerType?: GenerationTriggerType;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsArray()
  documentTypes?: string[];

  @IsOptional()
  @IsArray()
  caseStatuses?: string[];

  @IsOptional()
  @IsArray()
  workflowStages?: string[];

  @IsOptional()
  @IsObject()
  conditions?: any;

  @IsOptional()
  @IsEnum(DocumentGenerationType)
  targetDocumentType?: DocumentGenerationType;

  @IsOptional()
  @IsString()
  templateId?: string;

  @IsOptional()
  @IsString()
  @Transform(({ value }) => value?.toUpperCase())
  priority?: string;

  @IsOptional()
  @IsBoolean()
  autoGenerate?: boolean;

  @IsOptional()
  @IsBoolean()
  requiresReview?: boolean;

  @IsOptional()
  @IsBoolean()
  autoAssignReviewer?: boolean;

  @IsOptional()
  @IsEnum(UserRole)
  reviewerRole?: UserRole;

  @IsOptional()
  @IsArray()
  courtLevels?: string[];

  @IsOptional()
  @IsArray()
  jurisdictions?: string[];

  @IsOptional()
  @IsArray()
  caseTypes?: string[];

  @IsOptional()
  @IsNumber()
  @Min(0, { message: 'Delay minutes cannot be negative' })
  @Max(10080, {
    message: 'Delay minutes cannot exceed one week (10080 minutes)',
  })
  delayMinutes?: number;

  @IsOptional()
  @IsNumber()
  @Min(1, { message: 'Deadline days must be at least 1' })
  @Max(365, { message: 'Deadline days cannot exceed one year' })
  deadlineDays?: number;
}

// =====================================
// QUERY DTOs
// =====================================

export class GetDocumentsQueryDto {
  @IsOptional()
  @IsString()
  caseId?: string;

  @IsOptional()
  @IsEnum(DocumentGenerationType)
  documentType?: DocumentGenerationType;

  @IsOptional()
  @IsEnum(DocumentGenerationStatus)
  status?: DocumentGenerationStatus;

  @IsOptional()
  @IsString()
  templateId?: string;

  @IsOptional()
  @IsString()
  generatedBy?: string;

  @IsOptional()
  @IsString()
  currentReviewer?: string;

  @IsOptional()
  @IsBoolean()
  isLatest?: boolean;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @Transform(({ value }) => parseInt(value))
  @IsNumber()
  @Min(1, { message: 'Page must be at least 1' })
  page?: number = 1;

  @IsOptional()
  @Transform(({ value }) => parseInt(value))
  @IsNumber()
  @Min(1, { message: 'Limit must be at least 1' })
  @Max(100, { message: 'Limit cannot exceed 100' })
  limit?: number = 20;

  @IsOptional()
  @IsString()
  sortBy?: string = 'createdAt';

  @IsOptional()
  @IsString()
  @Transform(({ value }) => value?.toLowerCase())
  sortOrder?: 'asc' | 'desc' = 'desc';
}

export class GetTemplatesQueryDto {
  @IsOptional()
  @IsEnum(TemplateType)
  type?: TemplateType;

  @IsOptional()
  @IsEnum(DocumentGenerationType)
  documentType?: DocumentGenerationType;

  @IsOptional()
  @IsString()
  courtLevel?: string;

  @IsOptional()
  @IsString()
  jurisdiction?: string;

  @IsOptional()
  @IsString()
  language?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @Transform(({ value }) => parseInt(value))
  @IsNumber()
  @Min(1, { message: 'Page must be at least 1' })
  page?: number = 1;

  @IsOptional()
  @Transform(({ value }) => parseInt(value))
  @IsNumber()
  @Min(1, { message: 'Limit must be at least 1' })
  @Max(100, { message: 'Limit cannot exceed 100' })
  limit?: number = 20;

  @IsOptional()
  @IsString()
  sortBy?: string = 'createdAt';

  @IsOptional()
  @IsString()
  @Transform(({ value }) => value?.toLowerCase())
  sortOrder?: 'asc' | 'desc' = 'desc';
}

// =====================================
// RESPONSE DTOs
// =====================================

export class DocumentGenerationResponseDto {
  id: string;
  documentType: DocumentGenerationType;
  title: string;
  status: DocumentGenerationStatus;
  caseId: string;
  templateId?: string;
  triggerType: GenerationTriggerType;
  confidence?: number;
  generationTime?: number;
  version: number;
  isLatest: boolean;
  createdAt: Date;
  updatedAt: Date;
  generatedBy: string;
  currentReviewer?: string;
  approvedBy?: string;
  approvedAt?: Date;
  rejectedBy?: string;
  rejectedAt?: Date;
  publishedBy?: string;
  publishedAt?: Date;
}

export class TemplateResponseDto {
  id: string;
  name: string;
  description?: string;
  type: TemplateType;
  documentType: DocumentGenerationType;
  courtLevel: string;
  jurisdiction?: string;
  language: string;
  version: string;
  isActive: boolean;
  isDefault: boolean;
  createdAt: Date;
  updatedAt: Date;
  createdBy: string;
  lastModifiedBy?: string;
}

export class WorkflowSuggestionDto {
  caseId: string;
  suggestedDocumentType: DocumentGenerationType;
  templateId?: string;
  priority: string;
  reason: string;
  confidence: number;
  autoGenerate: boolean;
  requiresReview: boolean;
  estimatedCompletionTime: number; // in minutes
  triggerContext: any;
}
