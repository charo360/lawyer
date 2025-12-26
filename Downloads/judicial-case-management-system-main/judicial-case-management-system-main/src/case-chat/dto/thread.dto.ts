import {
  IsString,
  IsNotEmpty,
  IsOptional,
  MaxLength,
  IsBoolean,
} from 'class-validator';

export class CreateThreadDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000, { message: 'Initial message cannot exceed 2000 characters' })
  initialMessage: string;

  @IsOptional()
  @IsString()
  @MaxLength(500, { message: 'Context cannot exceed 500 characters' })
  context?: string;
}

export class ThreadMessageDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000, { message: 'Message cannot exceed 2000 characters' })
  message: string;

  @IsOptional()
  @IsBoolean()
  stream?: boolean = false;

  @IsOptional()
  @IsString()
  @MaxLength(200, {
    message: 'Additional instructions cannot exceed 200 characters',
  })
  additionalInstructions?: string;
}

export class ThreadResponseDto {
  id: string;
  caseId: string;
  userId: string;
  openaiThreadId: string;
  createdAt: Date;
  updatedAt: Date;
  metadata?: Record<string, any>;
}

export class ThreadMessageResponseDto {
  id: string;
  threadId: string;
  openaiThreadId: string;
  runId: string;
  userMessage: string;
  assistantResponse: string;
  sources?: ThreadSourceDto[];
  tokensUsed: number;
  responseTime: number;
  createdAt: Date;
  metadata?: Record<string, any>;
}

export class ThreadSourceDto {
  id: string;
  type: 'file_citation' | 'file_search' | 'document_reference';
  filename?: string;
  pageNumber?: number;
  documentId?: string;
  citation?: string;
  snippet?: string;
  confidence?: number;
}

export class StreamingMessageDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000, { message: 'Message cannot exceed 2000 characters' })
  message: string;

  @IsOptional()
  @IsString()
  @MaxLength(200, {
    message: 'Additional instructions cannot exceed 200 characters',
  })
  additionalInstructions?: string;
}

export class StreamChunkDto {
  threadId: string;
  runId: string;
  type: 'message_delta' | 'sources' | 'run_completed' | 'error';
  content?: string;
  sources?: ThreadSourceDto[];
  error?: string;
  metadata?: {
    tokensUsed?: number;
    responseTime?: number;
    runStatus?: string;
  };
}

export class AssistantInfoDto {
  id: string;
  caseId: string;
  openaiAssistantId: string;
  vectorStoreId?: string;
  name: string;
  instructions: string;
  model: string;
  tools: string[];
  createdAt: Date;
  updatedAt: Date;
}

export class CreateAssistantDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100, { message: 'Assistant name cannot exceed 100 characters' })
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000, {
    message: 'Custom instructions cannot exceed 1000 characters',
  })
  customInstructions?: string;
}

export class EnhancedChatResponseDto {
  id: string;
  threadId: string;
  openaiThreadId: string;
  runId: string;
  userMessage: string;
  assistantResponse: string;
  sources: ThreadSourceDto[];
  tokensUsed: number;
  responseTime: number;
  createdAt: Date;
  runStatus:
    | 'queued'
    | 'in_progress'
    | 'requires_action'
    | 'cancelling'
    | 'cancelled'
    | 'failed'
    | 'completed'
    | 'expired';
  metadata?: {
    modelUsed?: string;
    assistantId?: string;
    vectorStoreId?: string;
    citations?: number;
  };
}

export class ThreadListDto {
  @IsOptional()
  limit?: number = 20;

  @IsOptional()
  @IsString()
  order?: 'asc' | 'desc' = 'desc';

  @IsOptional()
  @IsString()
  after?: string;

  @IsOptional()
  @IsString()
  before?: string;
}

export class ThreadListResponseDto {
  threads: ThreadResponseDto[];
  hasMore: boolean;
  firstId?: string;
  lastId?: string;
}

export class ThreadMessagesDto {
  @IsOptional()
  limit?: number = 20;

  @IsOptional()
  @IsString()
  order?: 'asc' | 'desc' = 'asc';

  @IsOptional()
  @IsString()
  after?: string;

  @IsOptional()
  @IsString()
  before?: string;
}

export class ThreadMessageHistoryDto {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  sources?: ThreadSourceDto[];
  createdAt: Date;
  runId?: string;
  metadata?: Record<string, any>;
}

export class ThreadMessagesResponseDto {
  messages: ThreadMessageHistoryDto[];
  hasMore: boolean;
  firstId?: string;
  lastId?: string;
}
