import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsUUID,
  MaxLength,
  IsInt,
  Min,
} from 'class-validator';

export class CreateChatSessionDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100, { message: 'Session title cannot exceed 100 characters' })
  title: string;
}

export class UpdateChatSessionDto {
  @IsOptional()
  @IsString()
  @MaxLength(100, { message: 'Session title cannot exceed 100 characters' })
  title?: string;
}

export class ChatSessionResponseDto {
  id: string;
  caseId: string;
  userId: string;
  title?: string;
  totalMessages: number;
  tokensUsed: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  lastMessage?: {
    role: 'user' | 'assistant';
    content: string;
    timestamp: Date;
  };
}

export class ChatSessionListDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @IsInt()
  @Min(1)
  limit?: number = 10;

  @IsOptional()
  @IsString()
  search?: string;
}

export class ChatHistoryDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  limit?: number = 50;

  @IsOptional()
  @IsString()
  before?: string; // Message ID for pagination
}

export class ChatHistoryResponseDto {
  messages: Array<{
    id: string;
    role: 'user' | 'assistant';
    content: string;
    sources?: Array<{
      id: string;
      type: string;
      title: string;
      snippet: string;
    }>;
    timestamp: Date;
  }>;
  hasMore: boolean;
  nextCursor?: string;
}
