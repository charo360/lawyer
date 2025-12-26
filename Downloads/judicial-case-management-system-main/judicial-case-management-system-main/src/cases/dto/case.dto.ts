import {
  IsString,
  IsEnum,
  IsOptional,
  IsDateString,
  IsNumber,
  IsBoolean,
  IsArray,
  IsObject,
  IsNotEmpty,
  MaxLength,
  MinLength,
  Min,
  Max,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { CaseStatus, CaseType } from '@prisma/client';

export class UpdateCaseDto {
  @IsOptional()
  @IsString({ message: 'Case title must be a string' })
  @MinLength(10, { message: 'Case title must be at least 10 characters long' })
  @MaxLength(500, { message: 'Case title must not exceed 500 characters' })
  @Transform(({ value }) => value?.trim())
  title?: string;

  @IsOptional()
  @IsString({ message: 'Priority must be a string' })
  @Transform(({ value }) => value?.toUpperCase())
  priority?: string;

  @IsOptional()
  @IsString({ message: 'Category must be a string' })
  @MaxLength(100, { message: 'Category must not exceed 100 characters' })
  @Transform(({ value }) => value?.trim())
  category?: string;

  @IsOptional()
  @IsString({ message: 'Subject must be a string' })
  @MaxLength(200, { message: 'Subject must not exceed 200 characters' })
  @Transform(({ value }) => value?.trim())
  subject?: string;

  @IsOptional()
  @IsString({ message: 'Description must be a string' })
  @MaxLength(5000, { message: 'Description must not exceed 5000 characters' })
  @Transform(({ value }) => value?.trim())
  description?: string;

  @IsOptional()
  @IsString({ message: 'Summary must be a string' })
  @MaxLength(2000, { message: 'Summary must not exceed 2000 characters' })
  @Transform(({ value }) => value?.trim())
  summary?: string;

  @IsOptional()
  @IsString({ message: 'Facts must be a string' })
  @MaxLength(10000, { message: 'Facts must not exceed 10000 characters' })
  @Transform(({ value }) => value?.trim())
  facts?: string;

  @IsOptional()
  @IsArray({ message: 'Legal issues must be an array' })
  legalIssues?: any[];

  @IsOptional()
  @IsObject({ message: 'Parties must be an object' })
  parties?: any;

  @IsOptional()
  @IsObject({ message: 'Advocates must be an object' })
  advocates?: any;

  @IsOptional()
  @IsNumber({}, { message: 'Filing fee must be a number' })
  @Min(0, { message: 'Filing fee cannot be negative' })
  filingFee?: number;

  @IsOptional()
  @IsNumber({}, { message: 'Claim amount must be a number' })
  @Min(0, { message: 'Claim amount cannot be negative' })
  claimAmount?: number;

  @IsOptional()
  @IsDateString({}, { message: 'Next hearing date must be a valid date' })
  nextHearingDate?: string;

  @IsOptional()
  @IsString({ message: 'Judge ID must be a string' })
  judgeId?: string;

  @IsOptional()
  @IsString({ message: 'Court room must be a string' })
  @MaxLength(50, { message: 'Court room must not exceed 50 characters' })
  @Transform(({ value }) => value?.trim())
  courtRoom?: string;

  @IsOptional()
  @IsString({ message: 'Court station must be a string' })
  @MaxLength(100, { message: 'Court station must not exceed 100 characters' })
  @Transform(({ value }) => value?.trim())
  courtStation?: string;

  @IsOptional()
  @IsString({ message: 'Registrar ID must be a string' })
  registrarId?: string;

  @IsOptional()
  @IsString({ message: 'Current stage must be a string' })
  @MaxLength(100, { message: 'Current stage must not exceed 100 characters' })
  @Transform(({ value }) => value?.trim())
  currentStage?: string;

  @IsOptional()
  @IsNumber({}, { message: 'Progress percent must be a number' })
  @Min(0, { message: 'Progress percent must be between 0 and 100' })
  @Max(100, { message: 'Progress percent must be between 0 and 100' })
  progressPercent?: number;

  @IsOptional()
  @IsNumber({}, { message: 'Complexity score must be a number' })
  @Min(1, { message: 'Complexity score must be between 1 and 10' })
  @Max(10, { message: 'Complexity score must be between 1 and 10' })
  complexityScore?: number;

  @IsOptional()
  @IsNumber({}, { message: 'Estimated duration must be a number' })
  @Min(1, { message: 'Estimated duration must be at least 1 day' })
  estimatedDuration?: number;

  @IsOptional()
  @IsArray({ message: 'Tags must be an array' })
  @IsString({ each: true, message: 'Each tag must be a string' })
  tags?: string[];

  @IsOptional()
  @IsArray({ message: 'Keywords must be an array' })
  @IsString({ each: true, message: 'Each keyword must be a string' })
  keywords?: string[];

  @IsOptional()
  @IsBoolean({ message: 'Is urgent must be a boolean' })
  isUrgent?: boolean;

  @IsOptional()
  @IsBoolean({ message: 'Requires special handling must be a boolean' })
  requiresSpecialHandling?: boolean;

  @IsOptional()
  @IsString({ message: 'Confidentiality level must be a string' })
  @Transform(({ value }) => value?.toUpperCase())
  confidentialityLevel?: string;
}

export class UpdateCaseStatusDto {
  @IsEnum(CaseStatus, { message: 'Invalid case status' })
  status: CaseStatus;

  @IsOptional()
  @IsString({ message: 'Status reason must be a string' })
  @MaxLength(500, { message: 'Status reason must not exceed 500 characters' })
  @Transform(({ value }) => value?.trim())
  reason?: string;
}

export class AssignJudgeDto {
  @IsString({ message: 'Judge ID must be a string' })
  @IsNotEmpty({ message: 'Judge ID is required' })
  judgeId: string;

  @IsOptional()
  @IsString({ message: 'Court room must be a string' })
  @MaxLength(50, { message: 'Court room must not exceed 50 characters' })
  @Transform(({ value }) => value?.trim())
  courtRoom?: string;

  @IsOptional()
  @IsString({ message: 'Assignment reason must be a string' })
  @MaxLength(500, {
    message: 'Assignment reason must not exceed 500 characters',
  })
  @Transform(({ value }) => value?.trim())
  assignmentReason?: string;
}

export class CaseSearchQueryDto {
  @IsOptional()
  @IsEnum(CaseStatus, { message: 'Invalid case status' })
  status?: CaseStatus;

  @IsOptional()
  @IsEnum(CaseType, { message: 'Invalid case type' })
  type?: CaseType;

  @IsOptional()
  @IsString({ message: 'Priority must be a string' })
  @Transform(({ value }) => value?.toUpperCase())
  priority?: string;

  @IsOptional()
  @IsString({ message: 'Judge ID must be a string' })
  judgeId?: string;

  @IsOptional()
  @IsString({ message: 'Court station must be a string' })
  @MaxLength(100, { message: 'Court station must not exceed 100 characters' })
  courtStation?: string;

  @IsOptional()
  @IsBoolean({ message: 'Is urgent must be a boolean' })
  @Transform(({ value }) => {
    if (value === 'true') return true;
    if (value === 'false') return false;
    return value;
  })
  isUrgent?: boolean;

  @IsOptional()
  @IsString({ message: 'Confidentiality level must be a string' })
  @Transform(({ value }) => value?.toUpperCase())
  confidentialityLevel?: string;

  @IsOptional()
  @IsDateString({}, { message: 'From filing date must be a valid date' })
  fromFilingDate?: string;

  @IsOptional()
  @IsDateString({}, { message: 'To filing date must be a valid date' })
  toFilingDate?: string;

  @IsOptional()
  @IsDateString({}, { message: 'From ruling deadline must be a valid date' })
  fromRulingDeadline?: string;

  @IsOptional()
  @IsDateString({}, { message: 'To ruling deadline must be a valid date' })
  toRulingDeadline?: string;

  @IsOptional()
  @IsString({ message: 'Search query must be a string' })
  @MinLength(2, { message: 'Search query must be at least 2 characters long' })
  @MaxLength(100, { message: 'Search query must not exceed 100 characters' })
  search?: string;

  @IsOptional()
  @IsArray({ message: 'Tags must be an array' })
  @IsString({ each: true, message: 'Each tag must be a string' })
  tags?: string[];

  @IsOptional()
  @IsString({ message: 'Current stage must be a string' })
  @MaxLength(100, { message: 'Current stage must not exceed 100 characters' })
  currentStage?: string;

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

  @IsOptional()
  @IsString({ message: 'Sort by must be a string' })
  sortBy?: string;

  @IsOptional()
  @IsString({ message: 'Sort order must be a string' })
  @Transform(({ value }) => value?.toLowerCase())
  sortOrder?: 'asc' | 'desc';
}

// Response DTOs
export class CaseResponseDto {
  id: string;
  caseNumber: string;
  title: string;
  type: CaseType;
  status: CaseStatus;
  priority: string;
  category?: string | null;
  subject?: string | null;
  description?: string | null;
  summary?: string | null;
  filingDate: Date;
  nextHearingDate?: Date | null;
  rulingDeadline: Date;
  currentStage?: string | null;
  progressPercent: number;
  complexityScore?: number | null;
  estimatedDuration?: number | null;
  isUrgent: boolean;
  requiresSpecialHandling: boolean;
  confidentialityLevel: string;
  judge?: {
    id: string;
    fullName: string;
    title?: string | null;
    email?: string;
  } | null;
  creator?: {
    id: string;
    fullName: string;
  } | null;
  _count?: {
    documents: number;
    hearings: number;
    activities: number;
  };
  createdAt: Date;
  updatedAt: Date;
}

export class CaseDetailResponseDto extends CaseResponseDto {
  facts?: string | null;
  legalIssues?: any[] | null;
  parties: any;
  advocates?: any | null;
  filingFee?: number | null;
  claimAmount?: number | null;
  currency: string;
  courtRoom?: string | null;
  courtStation: string;
  registrarId?: string | null;
  tags?: string[] | null;
  keywords?: string[] | null;
  lastActivityDate: Date;
  isArchived: boolean;
  closureReason?: string | null;
  precedents?: any[];
  precedentCount?: number;
  closureDate?: Date | null;
  daysUntilDeadline: number;
  isOverdue: boolean;
  documents?:
    | {
        id: string;
        filename: string;
        originalName: string;
        documentType: string;
        processingStatus: string;
        uploadedAt: Date;
        size: number;
      }[]
    | null;
  hearings?:
    | {
        id: string;
        scheduledDateTime: Date;
        status: string;
        hearingType: string;
        courtroom: string;
        purpose?: string | null;
      }[]
    | null;
  activities?:
    | {
        id: string;
        action: string;
        description?: string | null;
        createdAt: Date;
        user: {
          fullName: string;
        };
      }[]
    | null;
  judgment?: {
    id: string;
    title: string;
    status: string;
    judgmentType: string;
    deliveredAt?: Date | null;
  } | null;
}

export class CaseStatsResponseDto {
  totalCases: number;
  activeCases: number;
  overdueRulings: number;
  urgentCases: number;
  upcomingDeadlines: number;
  statusDistribution: Record<CaseStatus, number>;
  typeDistribution: Record<CaseType, number>;
  priorityDistribution: Record<string, number>;
}

export class CasesListResponseDto {
  cases: CaseResponseDto[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

// Bulk Operations DTOs
export class BulkAssignJudgeDto {
  @IsArray()
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  caseIds: string[];

  @IsString()
  @IsNotEmpty()
  judgeId: string;

  @IsOptional()
  @IsString()
  courtRoom?: string;

  @IsOptional()
  @IsString()
  assignmentReason?: string;
}

export class BulkStatusUpdateDto {
  @IsArray()
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  caseIds: string[];

  @IsEnum(CaseStatus)
  status: CaseStatus;

  @IsOptional()
  @IsString()
  reason?: string;
}

export class BulkArchiveDto {
  @IsArray()
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  caseIds: string[];

  @IsOptional()
  @IsString()
  reason?: string;
}

export class BulkOperationResultDto {
  successCount: number;
  failureCount: number;
  totalCount: number;
  errors: Array<{
    caseId: string;
    error: string;
  }>;
  successfulCases: string[];
}
