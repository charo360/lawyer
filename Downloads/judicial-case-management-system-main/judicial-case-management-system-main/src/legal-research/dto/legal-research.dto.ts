import {
  IsString,
  IsOptional,
  IsNumber,
  IsArray,
  IsBoolean,
  IsEnum,
  IsDateString,
  Min,
  Max,
} from 'class-validator';
import { Type } from 'class-transformer';

export enum SessionType {
  CITATION_SEARCH = 'CITATION_SEARCH',
  PRECEDENT_ANALYSIS = 'PRECEDENT_ANALYSIS',
  SIMILAR_CASES = 'SIMILAR_CASES',
}

export enum SearchStrategy {
  EXACT_MATCH = 'EXACT_MATCH',
  SEMANTIC = 'SEMANTIC',
  HYBRID = 'HYBRID',
}

export enum UserFeedback {
  HELPFUL = 'HELPFUL',
  NOT_HELPFUL = 'NOT_HELPFUL',
  PARTIAL = 'PARTIAL',
}

export class ExtractCitationsDto {
  @IsString()
  text: string;

  @IsOptional()
  @IsString()
  documentId?: string;

  @IsOptional()
  @IsString()
  caseId?: string;
}

export class SearchPrecedentsDto {
  @IsString()
  query: string;

  @IsOptional()
  @IsString()
  caseId?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  courts?: string[];

  @IsOptional()
  @IsDateString()
  fromDate?: string;

  @IsOptional()
  @IsDateString()
  toDate?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  caseTypes?: string[];

  @IsOptional()
  @IsEnum(SearchStrategy)
  strategy?: SearchStrategy = SearchStrategy.HYBRID;

  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  @Min(1)
  @Max(50)
  limit?: number = 10;
}

export class AnalyzeRelevanceDto {
  @IsString()
  caseId: string;

  @IsString()
  citationText: string;

  @IsString()
  kenyaLawUrl: string;

  @IsOptional()
  @IsString()
  context?: string;
}

export class UpdateSessionFeedbackDto {
  @IsString()
  sessionId: string;

  @IsEnum(UserFeedback)
  feedback: UserFeedback;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsString()
  refinementQuery?: string;
}

export class CitationResult {
  citationText: string;
  court?: string;
  year?: string;
  caseNumber?: string;
  caseType?: string;
  confidence: number;
  position: number;
  context?: string;
}

export class SearchResult {
  citationText: string;
  kenyaLawUrl: string;
  caseName: string;
  court: string;
  decidedDate?: Date;
  summary: string;
  relevanceScore: number;
  matchedConcepts?: string[];
  keyPrinciples?: string[];
}

export class PrecedentAnalysis {
  caseId: string;
  precedents: SearchResult[];
  totalFound: number;
  searchStrategy: string;
  processingTime: number;
  suggestedRefinements?: string[];
}

export class LegalReferenceResponse {
  id: string;
  citationText: string;
  kenyaLawUrl: string;
  caseName: string;
  court: string;
  decidedDate?: Date;
  summary?: string;
  relevanceScore?: number;
  keyPrinciples?: any;
  matchedConcepts?: any;
  isBindingPrecedent: boolean;
  courtHierarchy?: number;
  createdAt: Date;
}

export class ResearchSessionResponse {
  id: string;
  sessionType: string;
  status: string;
  searchQuery: string;
  resultsCount: number;
  searchResults?: any;
  startedAt: Date;
  completedAt?: Date;
  processingTime?: number;
}
