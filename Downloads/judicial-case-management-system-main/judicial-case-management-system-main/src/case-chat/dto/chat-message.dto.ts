import {
  IsString,
  IsNotEmpty,
  IsOptional,
  MaxLength,
  IsBoolean,
} from 'class-validator';

export class SendMessageDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000, { message: 'Message cannot exceed 2000 characters' })
  message: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty({ message: 'Session ID cannot be empty if provided' })
  sessionId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100, { message: 'Context hint cannot exceed 100 characters' })
  contextHint?: string; // Optional hint for better context retrieval

  @IsOptional()
  @IsBoolean()
  stream?: boolean = false; // Enable streaming responses

  @IsOptional()
  @IsString()
  @MaxLength(200, {
    message: 'Additional instructions cannot exceed 200 characters',
  })
  additionalInstructions?: string; // Additional context for the assistant
}

export class ChatMessageResponseDto {
  id: string;
  sessionId: string;
  message: string;
  response: string;
  sources?: Array<{
    id: string;
    type: 'document' | 'hearing' | 'case_fact' | 'legal_reference';
    title: string;
    snippet: string;
    confidence: number;
    documentType?: string;
    pageNumber?: number;
  }>;
  tokensUsed: number;
  responseTime: number; // in milliseconds
  createdAt: Date;
}

export class StreamingResponseChunkDto {
  sessionId: string;
  chunk: string;
  type: 'content' | 'sources' | 'complete';
  sources?: Array<{
    id: string;
    type: string;
    title: string;
    snippet: string;
    confidence: number;
  }>;
}

export class AssistantChatResponseDto {
  id: string;
  threadId: string; // OpenAI thread ID or internal thread ID
  runId: string; // OpenAI run ID
  sessionId?: string; // Backward compatibility with existing sessions
  userMessage: string;
  assistantResponse: string;
  sources: Array<{
    id: string;
    type:
      | 'file_citation'
      | 'file_search'
      | 'document_reference'
      | 'legal_reference';
    filename?: string;
    documentId?: string;
    title?: string;
    snippet?: string;
    pageNumber?: number;
    citation?: string;
    confidence?: number;
  }>;
  tokensUsed: number;
  responseTime: number;
  createdAt: Date;
  runStatus?:
    | 'queued'
    | 'in_progress'
    | 'completed'
    | 'failed'
    | 'cancelled'
    | 'expired';
  metadata?: {
    assistantId?: string;
    model?: string;
    vectorStoreId?: string;
    citationsCount?: number;
  };
}

export class AssistantStreamChunkDto {
  threadId: string;
  runId: string;
  sessionId?: string; // Backward compatibility
  type:
    | 'message_start'
    | 'message_delta'
    | 'message_done'
    | 'run_step'
    | 'run_completed'
    | 'error';
  content?: string;
  sources?: Array<{
    id: string;
    type: string;
    filename?: string;
    title?: string;
    snippet?: string;
    pageNumber?: number;
  }>;
  runStatus?: string;
  error?: string;
  metadata?: {
    tokensUsed?: number;
    responseTime?: number;
  };
}
