import {
  Controller,
  Post,
  Get,
  Put,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
  BadRequestException,
  NotFoundException,
  Sse,
  MessageEvent,
  Res,
} from '@nestjs/common';
import { Response } from 'express';
import { Observable } from 'rxjs';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { UserRole } from '@prisma/client';
import { ParseCuidPipe } from '../common/pipes/parse-cuid.pipe';
import { CaseChatService } from './case-chat.service';
import { ChatHistoryService } from './services/chat-history.service';
import { AssistantService } from './services/assistant.service';
import { ThreadService } from './services/thread.service';
import { FileSearchService } from './services/file-search.service';
import { AssistantLifecycleService } from './services/assistant-lifecycle.service';
import { PrismaService } from '../database/prisma.service';
import {
  SendMessageDto,
  AssistantStreamChunkDto,
} from './dto/chat-message.dto';
import {
  CreateChatSessionDto,
  UpdateChatSessionDto,
  ChatSessionListDto,
  ChatHistoryDto,
  ChatSessionResponseDto,
  ChatHistoryResponseDto,
} from './dto/chat-session.dto';
import {
  CreateThreadDto,
  ThreadResponseDto,
  ThreadListDto,
  ThreadListResponseDto,
  ThreadMessagesDto,
  ThreadMessagesResponseDto,
  StreamingMessageDto,
} from './dto/thread.dto';
import { AuditLogService } from '../common/filters/audit-log.service';

@Controller('case-chat')
@UseGuards(JwtAuthGuard, RolesGuard)
export class CaseChatController {
  constructor(
    private readonly caseChatService: CaseChatService,
    private readonly chatHistoryService: ChatHistoryService,
    private readonly assistantService: AssistantService,
    private readonly threadService: ThreadService,
    private readonly fileSearchService: FileSearchService,
    private readonly assistantLifecycleService: AssistantLifecycleService,
    private readonly prisma: PrismaService,
    private readonly auditLogService: AuditLogService,
  ) {}

  /**
   * Send a message using OpenAI Assistant/Thread API with streaming (always enabled)
   */
  @Post(':caseId/messages')
  @Roles(
    UserRole.ADMIN,
    UserRole.REGISTRAR,
    UserRole.JUDGE,
    UserRole.CLERK,
    UserRole.ADVOCATE,
  )
  @HttpCode(HttpStatus.OK)
  async sendMessage(
    @Param('caseId', ParseCuidPipe) caseId: string,
    @Body() sendMessageDto: SendMessageDto,
    @CurrentUser('id') userId: string,
    @Res() response: Response,
  ): Promise<void> {
    try {
      // Always use streaming response with SSE
      return this.handleStreamingMessage(
        caseId,
        sendMessageDto,
        userId,
        response,
      );
    } catch (error) {
      if (
        error.message.includes('Access denied') ||
        error.message.includes('not found') ||
        error.message.includes('Case not found')
      ) {
        throw new NotFoundException({
          success: false,
          message: error.message,
          error: 'CASE_ACCESS_DENIED',
        });
      }

      throw new BadRequestException({
        success: false,
        message: 'Failed to process assistant message',
        error: error.message,
      });
    }
  }

  // ==================== THREAD MANAGEMENT ENDPOINTS ====================

  /**
   * Create a new thread for a case
   */
  @Post(':caseId/threads')
  @Roles(
    UserRole.ADMIN,
    UserRole.REGISTRAR,
    UserRole.JUDGE,
    UserRole.CLERK,
    UserRole.ADVOCATE,
  )
  @HttpCode(HttpStatus.CREATED)
  async createThread(
    @Param('caseId', ParseCuidPipe) caseId: string,
    @Body() createThreadDto: CreateThreadDto,
    @CurrentUser('id') userId: string,
  ): Promise<ThreadResponseDto> {
    try {
      const thread = await this.threadService.createThread({
        caseId,
        userId,
        initialMessage: {
          role: 'user',
          content: createThreadDto.initialMessage,
        },
        metadata: {
          context: createThreadDto.context || '',
          createdAt: new Date().toISOString(),
        },
      });

      // Log thread creation
      this.auditLogService.logUserAction(
        userId,
        'THREAD_CREATED',
        'Thread',
        thread.id,
        {
          caseId,
          openaiThreadId: (thread as any).openaiThreadId || thread.id,
        },
      );

      return {
        id: thread.id,
        caseId: caseId,
        userId: userId,
        openaiThreadId: (thread as any).openaiThreadId || thread.id,
        createdAt: new Date(),
        updatedAt: new Date(),
        metadata: thread.metadata,
      };
    } catch (error) {
      if (error.message.includes('not found')) {
        throw new NotFoundException({
          success: false,
          message: 'Case not found',
          error: 'CASE_NOT_FOUND',
        });
      }

      throw new BadRequestException({
        success: false,
        message: 'Failed to create thread',
        error: error.message,
      });
    }
  }

  /**
   * Get threads for a case
   */
  @Get(':caseId/threads')
  @Roles(
    UserRole.ADMIN,
    UserRole.REGISTRAR,
    UserRole.JUDGE,
    UserRole.CLERK,
    UserRole.ADVOCATE,
  )
  async getThreads(
    @Param('caseId', ParseCuidPipe) caseId: string,
    @Query() query: ThreadListDto,
    @CurrentUser('id') userId: string,
  ): Promise<ThreadListResponseDto> {
    try {
      // Placeholder implementation - will be properly implemented in service
      const threads = {
        threads: [],
        hasMore: false,
        firstId: undefined,
        lastId: undefined,
      };

      return threads;
    } catch (error) {
      if (
        error.message.includes('Access denied') ||
        error.message.includes('not found')
      ) {
        throw new NotFoundException({
          success: false,
          message: error.message,
          error: 'CASE_ACCESS_DENIED',
        });
      }

      throw new BadRequestException({
        success: false,
        message: 'Failed to get threads',
        error: error.message,
      });
    }
  }

  /**
   * Get messages from a thread
   */
  @Get('threads/:threadId/messages')
  @Roles(
    UserRole.ADMIN,
    UserRole.REGISTRAR,
    UserRole.JUDGE,
    UserRole.CLERK,
    UserRole.ADVOCATE,
  )
  async getThreadMessages(
    @Param('threadId', ParseCuidPipe) threadId: string,
    @Query() query: ThreadMessagesDto,
    @CurrentUser('id') userId: string,
  ): Promise<ThreadMessagesResponseDto> {
    try {
      const messagesResponse = await this.threadService.getMessages(threadId, {
        limit: query.limit,
        order: query.order,
        after: query.after,
        before: query.before,
      });

      return {
        messages: messagesResponse.messages.map((msg) => ({
          id: msg.id,
          role: msg.role,
          content: Array.isArray(msg.content)
            ? msg.content.map((c: any) => c.text?.value || '').join('')
            : msg.content || '',
          sources: [], // Extract from content if needed
          createdAt: new Date(msg.created_at * 1000),
          runId: (msg as any).run_id,
          metadata: msg.metadata,
        })),
        hasMore: messagesResponse.has_more,
        firstId: messagesResponse.first_id,
        lastId: messagesResponse.last_id,
      };
    } catch (error) {
      if (error.message.includes('not found')) {
        throw new NotFoundException({
          success: false,
          message: 'Thread not found',
          error: 'THREAD_NOT_FOUND',
        });
      }

      if (error.message.includes('Access denied')) {
        throw new NotFoundException({
          success: false,
          message: 'Access denied to this thread',
          error: 'THREAD_ACCESS_DENIED',
        });
      }

      throw new BadRequestException({
        success: false,
        message: 'Failed to get thread messages',
        error: error.message,
      });
    }
  }

  /**
   * Delete a thread
   */
  @Delete('threads/:threadId')
  @Roles(UserRole.ADMIN, UserRole.REGISTRAR, UserRole.JUDGE, UserRole.CLERK)
  @HttpCode(HttpStatus.OK)
  async deleteThread(
    @Param('threadId', ParseCuidPipe) threadId: string,
    @CurrentUser('id') userId: string,
  ): Promise<{ success: boolean }> {
    try {
      await this.threadService.deleteThread(threadId);

      // Log thread deletion
      this.auditLogService.logUserAction(
        userId,
        'THREAD_DELETED',
        'Thread',
        threadId,
        {},
      );

      return { success: true };
    } catch (error) {
      if (error.message.includes('not found')) {
        throw new NotFoundException({
          success: false,
          message: 'Thread not found',
          error: 'THREAD_NOT_FOUND',
        });
      }

      throw new BadRequestException({
        success: false,
        message: 'Failed to delete thread',
        error: error.message,
      });
    }
  }

  // ==================== STREAMING ENDPOINTS ====================

  /**
   * Get streaming events for a case using Server-Sent Events
   */
  @Sse(':caseId/events')
  @Roles(
    UserRole.ADMIN,
    UserRole.REGISTRAR,
    UserRole.JUDGE,
    UserRole.CLERK,
    UserRole.ADVOCATE,
  )
  getCaseEvents(
    @Param('caseId', ParseCuidPipe) caseId: string,
    @CurrentUser('id') userId: string,
  ): Observable<MessageEvent> {
    // This would be implemented with a proper event system
    // For now, return an empty observable
    return new Observable<MessageEvent>((observer) => {
      // Set up event listeners for case-related events
      const eventHandler = (event: any) => {
        observer.next({
          data: JSON.stringify({
            type: event.type,
            caseId,
            data: event.data,
            timestamp: new Date().toISOString(),
          }),
        } as MessageEvent);
      };

      // Cleanup on disconnect
      return () => {
        // Remove event listeners
      };
    });
  }

  /**
   * Create a new chat session
   */
  @Post(':caseId/sessions')
  @Roles(
    UserRole.ADMIN,
    UserRole.REGISTRAR,
    UserRole.JUDGE,
    UserRole.CLERK,
    UserRole.ADVOCATE,
  )
  @HttpCode(HttpStatus.CREATED)
  async createSession(
    @Param('caseId', ParseCuidPipe) caseId: string,
    @Body() createSessionDto: CreateChatSessionDto,
    @CurrentUser('id') userId: string,
  ): Promise<{ sessionId: string }> {
    try {
      const sessionId = await this.chatHistoryService.createSession(
        caseId,
        userId,
        createSessionDto.title,
      );

      // Log session creation
      this.auditLogService.logUserAction(
        userId,
        'CASE_CHAT_SESSION_CREATED',
        'ChatSession',
        sessionId,
        { caseId },
      );

      return { sessionId };
    } catch (error) {
      if (error.message.includes('not found')) {
        throw new NotFoundException({
          success: false,
          message: 'Case not found',
          error: 'CASE_NOT_FOUND',
        });
      }

      throw new BadRequestException({
        success: false,
        message: 'Failed to create chat session',
        error: error.message,
      });
    }
  }

  /**
   * Get chat sessions for a case
   */
  @Get(':caseId/sessions')
  @Roles(
    UserRole.ADMIN,
    UserRole.REGISTRAR,
    UserRole.JUDGE,
    UserRole.CLERK,
    UserRole.ADVOCATE,
  )
  async getCaseSessions(
    @Param('caseId', ParseCuidPipe) caseId: string,
    @Query() query: ChatSessionListDto,
    @CurrentUser('id') userId: string,
  ): Promise<{
    sessions: ChatSessionResponseDto[];
    pagination: {
      page: number;
      limit: number;
      total: number;
      pages: number;
    };
  }> {
    try {
      const { page = 1, limit = 10, search } = query;

      const result = await this.chatHistoryService.getCaseSessions(
        caseId,
        userId,
        page,
        limit,
        search,
      );

      return {
        sessions: result.sessions,
        pagination: {
          page,
          limit,
          total: result.total,
          pages: result.pages,
        },
      };
    } catch (error) {
      if (
        error.message.includes('Access denied') ||
        error.message.includes('not found')
      ) {
        throw new NotFoundException({
          success: false,
          message: error.message,
          error: 'CASE_ACCESS_DENIED',
        });
      }

      throw new BadRequestException({
        success: false,
        message: 'Failed to get chat sessions',
        error: error.message,
      });
    }
  }

  /**
   * Get chat history for a session
   */
  @Get('sessions/:sessionId/history')
  @Roles(
    UserRole.ADMIN,
    UserRole.REGISTRAR,
    UserRole.JUDGE,
    UserRole.CLERK,
    UserRole.ADVOCATE,
  )
  async getSessionHistory(
    @Param('sessionId', ParseCuidPipe) sessionId: string,
    @Query() query: ChatHistoryDto,
    @CurrentUser('id') userId: string,
  ): Promise<ChatHistoryResponseDto> {
    try {
      const { limit = 50, before } = query;

      const result = await this.chatHistoryService.getSessionHistory(
        sessionId,
        userId,
        limit,
        before,
      );

      return result;
    } catch (error) {
      if (error.message.includes('not found')) {
        throw new NotFoundException({
          success: false,
          message: 'Session not found',
          error: 'SESSION_NOT_FOUND',
        });
      }

      if (error.message.includes('Access denied')) {
        throw new NotFoundException({
          success: false,
          message: 'Access denied to this chat session',
          error: 'SESSION_ACCESS_DENIED',
        });
      }

      throw new BadRequestException({
        success: false,
        message: 'Failed to get session history',
        error: error.message,
      });
    }
  }

  /**
   * Update session title
   */
  @Put('sessions/:sessionId')
  @Roles(
    UserRole.ADMIN,
    UserRole.REGISTRAR,
    UserRole.JUDGE,
    UserRole.CLERK,
    UserRole.ADVOCATE,
  )
  @HttpCode(HttpStatus.OK)
  async updateSession(
    @Param('sessionId', ParseCuidPipe) sessionId: string,
    @Body() updateSessionDto: UpdateChatSessionDto,
    @CurrentUser('id') userId: string,
  ): Promise<{ success: boolean }> {
    try {
      if (updateSessionDto.title) {
        await this.chatHistoryService.updateSessionTitle(
          sessionId,
          userId,
          updateSessionDto.title,
        );
      }

      return { success: true };
    } catch (error) {
      if (error.message.includes('not found')) {
        throw new NotFoundException({
          success: false,
          message: 'Session not found',
          error: 'SESSION_NOT_FOUND',
        });
      }

      if (error.message.includes('Access denied')) {
        throw new NotFoundException({
          success: false,
          message: 'Access denied to this chat session',
          error: 'SESSION_ACCESS_DENIED',
        });
      }

      throw new BadRequestException({
        success: false,
        message: 'Failed to update session',
        error: error.message,
      });
    }
  }

  /**
   * Archive a chat session
   */
  @Put('sessions/:sessionId/archive')
  @Roles(
    UserRole.ADMIN,
    UserRole.REGISTRAR,
    UserRole.JUDGE,
    UserRole.CLERK,
    UserRole.ADVOCATE,
  )
  @HttpCode(HttpStatus.OK)
  async archiveSession(
    @Param('sessionId', ParseCuidPipe) sessionId: string,
    @CurrentUser('id') userId: string,
  ): Promise<{ success: boolean }> {
    try {
      await this.chatHistoryService.archiveSession(sessionId, userId);

      // Log session archival
      // this.auditLogService.logUserAction(
      //   userId,
      //   'CASE_CHAT_SESSION_ARCHIVED',
      //   'ChatSession',
      //   sessionId,
      //   {},
      // );

      return { success: true };
    } catch (error) {
      if (error.message.includes('not found')) {
        throw new NotFoundException({
          success: false,
          message: 'Session not found',
          error: 'SESSION_NOT_FOUND',
        });
      }

      throw new BadRequestException({
        success: false,
        message: 'Failed to archive session',
        error: error.message,
      });
    }
  }

  /**
   * Delete a chat session permanently
   */
  @Delete('sessions/:sessionId')
  @Roles(UserRole.ADMIN, UserRole.REGISTRAR, UserRole.JUDGE, UserRole.CLERK)
  @HttpCode(HttpStatus.OK)
  async deleteSession(
    @Param('sessionId', ParseCuidPipe) sessionId: string,
    @CurrentUser('id') userId: string,
  ): Promise<{ success: boolean }> {
    try {
      await this.chatHistoryService.deleteSession(sessionId, userId);

      // Log session deletion
      // this.auditLogService.logUserAction(
      //   userId,
      //   'CASE_CHAT_SESSION_DELETED',
      //   'ChatSession',
      //   sessionId,
      //   {},
      // );

      return { success: true };
    } catch (error) {
      if (error.message.includes('not found')) {
        throw new NotFoundException({
          success: false,
          message: 'Session not found',
          error: 'SESSION_NOT_FOUND',
        });
      }

      throw new BadRequestException({
        success: false,
        message: 'Failed to delete session',
        error: error.message,
      });
    }
  }

  /**
   * Get suggested questions for a case
   */
  @Get(':caseId/suggestions')
  @Roles(
    UserRole.ADMIN,
    UserRole.REGISTRAR,
    UserRole.JUDGE,
    UserRole.CLERK,
    UserRole.ADVOCATE,
  )
  async getSuggestions(
    @Param('caseId', ParseCuidPipe) caseId: string,
    @CurrentUser('id') userId: string,
  ): Promise<{ suggestions: string[] }> {
    try {
      const suggestions = await this.caseChatService.getSuggestedQuestions(
        caseId,
        userId,
      );
      return { suggestions };
    } catch (error) {
      if (
        error.message.includes('Access denied') ||
        error.message.includes('not found')
      ) {
        throw new NotFoundException({
          success: false,
          message: error.message,
          error: 'CASE_ACCESS_DENIED',
        });
      }

      throw new BadRequestException({
        success: false,
        message: 'Failed to get suggestions',
        error: error.message,
      });
    }
  }

  /**
   * Get chat session statistics for a case
   */
  @Get(':caseId/stats')
  @Roles(
    UserRole.ADMIN,
    UserRole.REGISTRAR,
    UserRole.JUDGE,
    UserRole.CLERK,
    UserRole.ADVOCATE,
  )
  async getCaseStats(
    @Param('caseId', ParseCuidPipe) caseId: string,
    @CurrentUser('id') userId: string,
  ): Promise<{
    totalSessions: number;
    activeSessions: number;
    totalMessages: number;
    totalTokensUsed: number;
  }> {
    try {
      const stats = await this.chatHistoryService.getCaseSessionStats(
        caseId,
        userId,
      );
      return stats;
    } catch (error) {
      if (
        error.message.includes('Access denied') ||
        error.message.includes('not found')
      ) {
        throw new NotFoundException({
          success: false,
          message: error.message,
          error: 'CASE_ACCESS_DENIED',
        });
      }

      throw new BadRequestException({
        success: false,
        message: 'Failed to get case stats',
        error: error.message,
      });
    }
  }

  /**
   * Search messages across all sessions for a case
   */
  @Get(':caseId/search')
  @Roles(
    UserRole.ADMIN,
    UserRole.REGISTRAR,
    UserRole.JUDGE,
    UserRole.CLERK,
    UserRole.ADVOCATE,
  )
  async searchMessages(
    @Param('caseId', ParseCuidPipe) caseId: string,
    @Query('q') query: string,
    @Query('limit') limit: number = 20,
    @CurrentUser('id') userId: string,
  ): Promise<{
    results: Array<{
      sessionId: string;
      sessionTitle?: string;
      message: {
        id: string;
        role: 'user' | 'assistant';
        content: string;
        timestamp: Date;
      };
    }>;
  }> {
    try {
      if (!query || query.trim().length === 0) {
        throw new BadRequestException('Search query is required');
      }

      const results = await this.chatHistoryService.searchMessages(
        caseId,
        userId,
        query.trim(),
        Math.min(limit, 50), // Cap at 50 results
      );

      return { results };
    } catch (error) {
      if (
        error.message.includes('Access denied') ||
        error.message.includes('not found')
      ) {
        throw new NotFoundException({
          success: false,
          message: error.message,
          error: 'CASE_ACCESS_DENIED',
        });
      }

      throw new BadRequestException({
        success: false,
        message: 'Failed to search messages',
        error: error.message,
      });
    }
  }

  // ==================== FILE SEARCH & CITATION ENDPOINTS ====================

  /**
   * Get document content from citation
   */
  @Get('citations/:documentId/content')
  @Roles(
    UserRole.ADMIN,
    UserRole.REGISTRAR,
    UserRole.JUDGE,
    UserRole.CLERK,
    UserRole.ADVOCATE,
  )
  async getCitationContent(
    @Param('documentId', ParseCuidPipe) documentId: string,
    @Query('page') page: number,
    @CurrentUser('id') userId: string,
  ): Promise<{
    id: string;
    filename: string;
    title?: string;
    content?: string;
    pageCount?: number;
    currentPage?: number;
    documentType: string;
    caseInfo?: {
      id: string;
      caseNumber: string;
      title: string;
    };
  }> {
    try {
      // Get document details and content
      const document = await this.prisma.document.findFirst({
        where: { id: documentId },
        include: {
          case: {
            select: {
              id: true,
              caseNumber: true,
              title: true,
            },
          },
        },
      });

      if (!document) {
        throw new NotFoundException({
          success: false,
          message: 'Document not found',
          error: 'DOCUMENT_NOT_FOUND',
        });
      }

      // Check case access
      if (document.caseId) {
        await this.validateCaseAccess(document.caseId, userId);
      }

      return {
        id: document.id,
        filename: document.filename,
        title: document.title || undefined,
        content: document.extractedText || undefined,
        pageCount: document.pageCount || undefined,
        currentPage: page || 1,
        documentType: document.documentType,
        caseInfo: document.case
          ? {
              id: document.case.id,
              caseNumber: document.case.caseNumber,
              title: document.case.title,
            }
          : undefined,
      };
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }

      if (error.message.includes('Access denied')) {
        throw new NotFoundException({
          success: false,
          message: 'Access denied to this document',
          error: 'DOCUMENT_ACCESS_DENIED',
        });
      }

      throw new BadRequestException({
        success: false,
        message: 'Failed to get document content',
        error: error.message,
      });
    }
  }

  /**
   * Get enhanced citation details with search ranking
   */
  @Get('threads/:threadId/citations')
  @Roles(
    UserRole.ADMIN,
    UserRole.REGISTRAR,
    UserRole.JUDGE,
    UserRole.CLERK,
    UserRole.ADVOCATE,
  )
  async getThreadCitations(
    @Param('threadId', ParseCuidPipe) threadId: string,
    @Query('runId') runId: string,
    @CurrentUser('id') userId: string,
  ): Promise<{
    sources: any[];
    ranking: {
      totalResults: number;
      hasRelevantDocuments: boolean;
      averageConfidence: number;
      noResultsReason?: string;
      searchSuggestions?: string[];
    };
  }> {
    try {
      if (!runId) {
        throw new BadRequestException('Run ID is required');
      }

      // Extract citations using enhanced file search service
      const sources = await this.fileSearchService.extractCitationsFromRun(
        threadId,
        runId,
      );

      // Get case ID from thread for ranking analysis
      const thread = await this.threadService.getThread(threadId);
      const caseId = (thread as any).caseId;

      if (!caseId) {
        throw new BadRequestException('Thread not associated with a case');
      }

      // Validate case access
      await this.validateCaseAccess(caseId, userId);

      // Analyze and rank search results
      const ranking = await this.fileSearchService.analyzeSearchResults(
        sources,
        caseId,
      );

      // Format sources for frontend
      const formattedSources =
        this.fileSearchService.formatSourcesForFrontend(sources);

      return {
        sources: formattedSources,
        ranking,
      };
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof BadRequestException
      ) {
        throw error;
      }

      throw new BadRequestException({
        success: false,
        message: 'Failed to get thread citations',
        error: error.message,
      });
    }
  }

  // ==================== ASSISTANT HEALTH CHECK ENDPOINTS ====================

  /**
   * Get assistant health check for a specific case
   */
  @Get(':caseId/assistant/health')
  @Roles(UserRole.ADMIN, UserRole.REGISTRAR, UserRole.JUDGE, UserRole.CLERK)
  async getAssistantHealth(
    @Param('caseId', ParseCuidPipe) caseId: string,
    @CurrentUser('id') userId: string,
  ): Promise<{
    assistantId: string;
    caseId: string;
    status: 'healthy' | 'unhealthy' | 'missing' | 'error';
    lastChecked: Date;
    issues?: string[];
    metrics?: {
      responseTime?: number;
      vectorStoreStatus?: string;
      documentCount?: number;
    };
  }> {
    try {
      // Validate case access
      await this.validateCaseAccess(caseId, userId);

      const healthCheck =
        await this.assistantLifecycleService.checkAssistantHealth(caseId);

      return healthCheck;
    } catch (error) {
      if (
        error.message.includes('Access denied') ||
        error.message.includes('not found')
      ) {
        throw new NotFoundException({
          success: false,
          message: error.message,
          error: 'CASE_ACCESS_DENIED',
        });
      }

      throw new BadRequestException({
        success: false,
        message: 'Failed to get assistant health status',
        error: error.message,
      });
    }
  }

  /**
   * Retry failed assistant creation for a case
   */
  @Post(':caseId/assistant/retry')
  @Roles(UserRole.ADMIN, UserRole.REGISTRAR, UserRole.JUDGE)
  @HttpCode(HttpStatus.OK)
  async retryAssistantCreation(
    @Param('caseId', ParseCuidPipe) caseId: string,
    @CurrentUser('id') userId: string,
  ): Promise<{
    success: boolean;
    assistantId?: string;
    vectorStoreId?: string;
    error?: string;
    message: string;
  }> {
    try {
      // Validate case access
      await this.validateCaseAccess(caseId, userId);

      const result =
        await this.assistantLifecycleService.retryAssistantCreation(caseId);

      // Log the retry attempt
      this.auditLogService.logUserAction(
        userId,
        'ASSISTANT_CREATION_RETRY',
        'Assistant',
        result.assistantId || caseId,
        {
          caseId,
          success: result.success,
          error: result.error,
        },
      );

      return {
        ...result,
        message: result.success
          ? 'Assistant created successfully'
          : `Failed to create assistant: ${result.error}`,
      };
    } catch (error) {
      if (
        error.message.includes('Access denied') ||
        error.message.includes('not found')
      ) {
        throw new NotFoundException({
          success: false,
          message: error.message,
          error: 'CASE_ACCESS_DENIED',
        });
      }

      throw new BadRequestException({
        success: false,
        message: 'Failed to retry assistant creation',
        error: error.message,
      });
    }
  }

  /**
   * Bulk health check for all assistants (admin only)
   */
  @Get('assistants/health/bulk')
  @Roles(UserRole.ADMIN, UserRole.REGISTRAR)
  async bulkAssistantHealthCheck(@CurrentUser('id') userId: string): Promise<{
    summary: {
      total: number;
      healthy: number;
      unhealthy: number;
      missing: number;
      error: number;
    };
    details: Array<{
      assistantId: string;
      caseId: string;
      status: 'healthy' | 'unhealthy' | 'missing' | 'error';
      lastChecked: Date;
      issues?: string[];
      metrics?: {
        responseTime?: number;
        vectorStoreStatus?: string;
        documentCount?: number;
      };
    }>;
  }> {
    try {
      const healthChecks =
        await this.assistantLifecycleService.performBulkHealthCheck();

      const summary = {
        total: healthChecks.length,
        healthy: healthChecks.filter((check) => check.status === 'healthy')
          .length,
        unhealthy: healthChecks.filter((check) => check.status === 'unhealthy')
          .length,
        missing: healthChecks.filter((check) => check.status === 'missing')
          .length,
        error: healthChecks.filter((check) => check.status === 'error').length,
      };

      // Log bulk health check
      this.auditLogService.logUserAction(
        userId,
        'BULK_ASSISTANT_HEALTH_CHECK',
        'Assistant',
        'bulk',
        summary,
      );

      return {
        summary,
        details: healthChecks,
      };
    } catch (error) {
      throw new BadRequestException({
        success: false,
        message: 'Failed to perform bulk health check',
        error: error.message,
      });
    }
  }

  /**
   * Get assistant lifecycle statistics (admin only)
   */
  @Get('assistants/statistics')
  @Roles(UserRole.ADMIN, UserRole.REGISTRAR)
  async getAssistantLifecycleStatistics(): Promise<{
    totalCases: number;
    casesWithAssistants: number;
    casesWithoutAssistants: number;
    casesWithVectorStores: number;
    averageDocumentsPerCase: number;
    recentlyCreated: number;
    recentlyUpdated: number;
  }> {
    try {
      return await this.assistantLifecycleService.getLifecycleStatistics();
    } catch (error) {
      throw new BadRequestException({
        success: false,
        message: 'Failed to get lifecycle statistics',
        error: error.message,
      });
    }
  }

  /**
   * Validate case access for the current user
   */
  private async validateCaseAccess(
    caseId: string,
    userId: string,
  ): Promise<void> {
    const caseData = await this.prisma.case.findUnique({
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

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });

    // Check basic access
    const hasAccess =
      caseData.judgeId === userId ||
      caseData.createdBy === userId ||
      (user && ['ADMIN', 'REGISTRAR'].includes(user.role));

    if (!hasAccess) {
      throw new Error('Access denied to this case');
    }

    // Check confidentiality level access
    if (caseData.confidentialityLevel === 'CONFIDENTIAL') {
      const hasConfidentialAccess =
        caseData.judgeId === userId ||
        (user && ['ADMIN', 'JUDGE'].includes(user.role));

      if (!hasConfidentialAccess) {
        throw new Error('Access denied to this confidential case');
      }
    }
  }

  /**
   * Handle streaming message response using Server-Sent Events
   */
  private async handleStreamingMessage(
    caseId: string,
    sendMessageDto: SendMessageDto,
    userId: string,
    response: Response,
  ): Promise<void> {
    // Set SSE headers
    response.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Cache-Control',
    });

    try {
      // Use the CaseChatService's streaming method
      await this.caseChatService.processMessageStream(
        sendMessageDto.message,
        caseId,
        userId,
        sendMessageDto.sessionId,
        {
          onChunk: (chunk: string) => {
            const data: AssistantStreamChunkDto = {
              threadId: 'streaming',
              runId: 'streaming',
              sessionId: sendMessageDto.sessionId,
              type: 'message_delta',
              content: chunk,
            };
            response.write(`data: ${JSON.stringify(data)}\n\n`);
          },
          onSources: (sources: any[]) => {
            const data: AssistantStreamChunkDto = {
              threadId: 'streaming',
              runId: 'streaming',
              sessionId: sendMessageDto.sessionId,
              type: 'run_completed',
              sources: sources.map((s) => ({
                id: s.id,
                type: s.type,
                filename: s.filename,
                title: s.title,
                snippet: s.snippet,
                pageNumber: s.pageNumber,
              })),
            };
            response.write(`data: ${JSON.stringify(data)}\n\n`);
          },
          onComplete: (chatResponse) => {
            const data: AssistantStreamChunkDto = {
              threadId: chatResponse.threadId,
              runId: chatResponse.runId,
              sessionId: chatResponse.sessionId,
              type: 'run_completed',
              runStatus: 'completed',
              metadata: {
                tokensUsed: chatResponse.tokensUsed,
                responseTime: chatResponse.responseTime,
              },
            };
            response.write(`data: ${JSON.stringify(data)}\n\n`);
            response.end();
          },
          onError: (error: Error) => {
            const data: AssistantStreamChunkDto = {
              threadId: 'error',
              runId: 'error',
              sessionId: sendMessageDto.sessionId,
              type: 'error',
              error: error.message,
            };
            response.write(`data: ${JSON.stringify(data)}\n\n`);
            response.end();
          },
        },
      );

      // Log the interaction
      this.auditLogService.logUserAction(
        userId,
        'CASE_CHAT_MESSAGE',
        'CaseChat',
        caseId,
        {
          message: sendMessageDto.message,
        },
      );
    } catch (error) {
      const errorData: AssistantStreamChunkDto = {
        threadId: 'error',
        runId: 'error',
        sessionId: sendMessageDto.sessionId,
        type: 'error',
        error: error.message,
      };
      response.write(`data: ${JSON.stringify(errorData)}\n\n`);
      response.end();
    }
  }
}
