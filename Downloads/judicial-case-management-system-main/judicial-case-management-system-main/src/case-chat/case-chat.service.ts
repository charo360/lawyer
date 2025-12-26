import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { ThreadService } from './services/thread.service';
import { AssistantService } from './services/assistant.service';
import { ChatHistoryService } from './services/chat-history.service';
import { UsageTrackingService } from './services/usage-tracking.service';
import { FileSearchService } from './services/file-search.service';

export interface ChatResponse {
  sessionId: string;
  messageId: string;
  threadId: string;
  runId: string;
  response: string;
  sources: Array<{
    id: string;
    type: 'file_citation' | 'file_search' | 'document_reference';
    filename?: string;
    title?: string;
    snippet?: string;
    pageNumber?: number;
    citation?: string;
    confidence?: number;
  }>;
  tokensUsed: number;
  responseTime: number;
  metadata?: {
    assistantId?: string;
    modelUsed?: string;
    vectorStoreId?: string;
  };
}

export interface StreamingChatOptions {
  onChunk?: (chunk: string) => void;
  onSources?: (sources: any[]) => void;
  onComplete?: (response: ChatResponse) => void;
  onError?: (error: Error) => void;
}

@Injectable()
export class CaseChatService {
  private readonly logger = new Logger(CaseChatService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly threadService: ThreadService,
    private readonly assistantService: AssistantService,
    private readonly chatHistoryService: ChatHistoryService,
    private readonly usageTrackingService: UsageTrackingService,
    private readonly fileSearchService: FileSearchService,
  ) {}

  /**
   * Process a chat message and return a response using OpenAI Assistant
   */
  async processMessage(
    message: string,
    caseId: string,
    userId: string,
    sessionId?: string,
  ): Promise<ChatResponse> {
    const startTime = Date.now();

    try {
      this.logger.debug(
        `Processing message for case ${caseId} using OpenAI Assistant`,
      );

      // 1. Create or get session for backward compatibility
      const actualSessionId =
        sessionId ||
        (await this.chatHistoryService.createSession(caseId, userId));

      // 2. Create thread for this conversation (simplified for now)
      const thread = await this.threadService.createThread({
        caseId,
        userId,
        initialMessage: {
          role: 'user',
          content: message,
        },
      });

      // 3. Ensure case has an assistant
      const caseData = await this.getCaseWithAssistant(caseId);
      if (!caseData.assistantId) {
        throw new Error(
          'Case assistant not found. Please ensure the case is properly configured.',
        );
      }

      // 4. Run assistant on the thread
      const runResult = await this.threadService.runAssistant(
        thread.id,
        caseData.assistantId,
        {},
      );

      // 5. Extract citations from assistant response using enhanced file search
      const sources = await this.fileSearchService.extractCitationsFromRun(
        thread.id,
        runResult.id,
      );

      // 6. Add messages to chat history for backward compatibility
      await this.chatHistoryService.addMessage(
        actualSessionId,
        'user',
        message,
      );

      // 6. Wait for completion and get response
      const assistantResponse = await this.getAssistantResponse(
        thread.id,
        runResult.id,
      );
      const tokensUsed = runResult.usage?.total_tokens || 0;

      const messageId = await this.chatHistoryService.addMessage(
        actualSessionId,
        'assistant',
        assistantResponse,
        sources.map((s) => ({
          id: s.id,
          type: s.type,
          title: s.title || s.filename || 'Document',
          snippet: s.snippet || '',
          confidence: s.confidence,
        })),
        tokensUsed,
      );

      // 7. Track usage for cost monitoring
      await this.usageTrackingService.trackConversation({
        caseId,
        userId,
        threadId: thread.id,
        runId: runResult.id,
        tokensUsed,
        model: 'gpt-4-turbo-preview',
        responseTime: Date.now() - startTime,
      });

      const responseTime = Date.now() - startTime;

      const response: ChatResponse = {
        sessionId: actualSessionId,
        messageId,
        threadId: thread.id,
        runId: runResult.id,
        response: assistantResponse,
        sources: sources.map((s) => ({
          id: s.id,
          type: s.type,
          filename: s.filename,
          title: s.title,
          snippet: s.snippet,
          pageNumber: s.pageNumber,
          citation: s.citation,
          confidence: s.confidence,
        })),
        tokensUsed,
        responseTime,
        metadata: {
          assistantId: caseData.assistantId,
          modelUsed: runResult.model,
          vectorStoreId: caseData.vectorStoreId || undefined,
        },
      };

      this.logger.debug(
        `Message processed using Assistant: ${responseTime}ms, ${response.tokensUsed} tokens`,
      );

      return response;
    } catch (error) {
      this.logger.error(
        `Failed to process message with Assistant: ${error.message}`,
        error.stack,
      );
      throw new Error(`Failed to process message: ${error.message}`);
    }
  }

  /**
   * Process a message with streaming response using OpenAI Assistant
   */
  async processMessageStream(
    message: string,
    caseId: string,
    userId: string,
    sessionId?: string,
    options?: StreamingChatOptions,
  ): Promise<void> {
    const startTime = Date.now();

    try {
      this.logger.debug(
        `Processing streaming message for case ${caseId} using Assistant`,
      );

      // 1. Create or get session for backward compatibility
      const actualSessionId =
        sessionId ||
        (await this.chatHistoryService.createSession(caseId, userId));

      // 2. Create thread for this conversation
      const thread = await this.threadService.createThread({
        caseId,
        userId,
        initialMessage: {
          role: 'user',
          content: message,
        },
      });

      // 3. Ensure case has an assistant
      const caseData = await this.getCaseWithAssistant(caseId);
      if (!caseData.assistantId) {
        throw new Error(
          'Case assistant not found. Please ensure the case is properly configured.',
        );
      }

      // 4. Set up streaming callbacks
      let fullResponse = '';
      let totalTokens = 0;
      let sources: any[] = [];
      let runId = '';

      const streamingCallbacks = {
        onMessage: (delta: string) => {
          // Clean citation markers before accumulating response
          const cleanedDelta = this.cleanCitationMarkers(delta);
          fullResponse += cleanedDelta;
          if (options?.onChunk) {
            options.onChunk(cleanedDelta);
          }
        },
        onCompleted: async (run: any) => {
          runId = run.id;
          totalTokens = run.usage?.total_tokens || 0;

          // Extract citations from completed run using enhanced file search
          sources = await this.fileSearchService.extractCitationsFromRun(
            thread.id,
            run.id,
          );

          if (options?.onSources) {
            options.onSources(sources);
          }
        },
        onError: (error: Error) => {
          if (options?.onError) {
            options.onError(error);
          }
        },
      };

      // 5. Run assistant with streaming
      await this.threadService.runAssistantStream(
        thread.id,
        caseData.assistantId,
        {},
        streamingCallbacks,
      );

      // 6. Add messages to chat history for backward compatibility
      await this.chatHistoryService.addMessage(
        actualSessionId,
        'user',
        message,
      );

      const messageId = await this.chatHistoryService.addMessage(
        actualSessionId,
        'assistant',
        fullResponse,
        sources,
        totalTokens,
      );

      // 7. Track usage for cost monitoring
      if (thread.dbThreadId) {
        await this.usageTrackingService.trackConversation({
          caseId,
          userId,
          threadId: thread.dbThreadId, // Use database thread ID for foreign key
          runId,
          tokensUsed: totalTokens,
          model: 'gpt-4-turbo-preview',
          responseTime: Date.now() - startTime,
        });
      }

      const responseTime = Date.now() - startTime;

      // 8. Send completion signal
      if (options?.onComplete) {
        const response: ChatResponse = {
          sessionId: actualSessionId,
          messageId,
          threadId: thread.id,
          runId,
          response: fullResponse,
          sources,
          tokensUsed: totalTokens,
          responseTime,
          metadata: {
            assistantId: caseData.assistantId,
            modelUsed: 'gpt-4-turbo-preview',
            vectorStoreId: caseData.vectorStoreId || undefined,
          },
        };
        options.onComplete(response);
      }

      this.logger.debug(
        `Streaming Assistant response completed: ${responseTime}ms, ${totalTokens} tokens`,
      );
    } catch (error) {
      this.logger.error(
        `Failed to process streaming message with Assistant: ${error.message}`,
        error.stack,
      );
      if (options?.onError) {
        options.onError(error);
      } else {
        throw error;
      }
    }
  }

  /**
   * Get suggested questions for a case
   */
  async getSuggestedQuestions(
    caseId: string,
    userId: string,
  ): Promise<string[]> {
    try {
      // Validate case access
      await this.validateCaseAccess(caseId, userId);

      const caseData = await this.prisma.case.findUnique({
        where: { id: caseId },
        select: {
          type: true,
          status: true,
          description: true,
          facts: true,
          legalIssues: true,
        },
      });

      if (!caseData) {
        throw new NotFoundException('Case not found');
      }

      // Generate context-aware suggestions based on case type and status
      const suggestions = this.generateContextualSuggestions(caseData);

      return suggestions;
    } catch (error) {
      this.logger.error(
        `Failed to get suggested questions: ${error.message}`,
        error.stack,
      );
      throw new Error(`Failed to get suggested questions: ${error.message}`);
    }
  }

  /**
   * Get assistant response from a completed run
   */
  private async getAssistantResponse(
    threadId: string,
    runId: string,
  ): Promise<string> {
    try {
      // Get messages from the thread after the run completed
      const messagesResponse = await this.threadService.getMessages(threadId);

      // Find the latest assistant message
      for (const message of messagesResponse.messages) {
        if (message.role === 'assistant' && message.run_id === runId) {
          if (message.content && message.content.length > 0) {
            const textContent = message.content.find((c) => c.type === 'text');
            if (textContent && textContent.text) {
              // Clean up OpenAI citation markers from the response
              return this.cleanCitationMarkers(textContent.text.value);
            }
          }
        }
      }

      return 'No response generated by assistant';
    } catch (error) {
      this.logger.error(`Failed to get assistant response: ${error.message}`);
      return 'Error retrieving assistant response';
    }
  }

  /**
   * Clean OpenAI citation markers from response text
   * Removes patterns like [4:0†source], [4:1†source], etc.
   */
  private cleanCitationMarkers(text: string): string {
    // Remove OpenAI's internal citation markers: [number:number†source]
    // These will be provided separately in the sources array
    return text.replace(/\[\d+:\d+†[^\]]+\]/g, '');
  }

  /**
   * Get case data with assistant information
   */
  private async getCaseWithAssistant(caseId: string): Promise<{
    assistantId: string;
    vectorStoreId?: string;
  }> {
    const caseData = await this.prisma.case.findUnique({
      where: { id: caseId },
      select: {
        assistantId: true,
        vectorStoreId: true,
      },
    });

    if (!caseData) {
      throw new NotFoundException('Case not found');
    }

    if (!caseData.assistantId) {
      // Get case details for assistant creation
      const caseDetails = await this.prisma.case.findUnique({
        where: { id: caseId },
        select: { title: true, type: true, description: true },
      });

      // Create assistant if it doesn't exist
      const assistant = await this.assistantService.createAssistant({
        caseId,
        caseTitle: caseDetails?.title || `Case ${caseId}`,
        caseType: caseDetails?.type || 'CIVIL',
        caseDescription: caseDetails?.description || undefined,
        vectorStoreId: caseData.vectorStoreId || undefined,
      });

      // Update case with assistant ID
      await this.prisma.case.update({
        where: { id: caseId },
        data: { assistantId: assistant.id },
      });

      return {
        assistantId: assistant.id,
        vectorStoreId: caseData.vectorStoreId || undefined,
      };
    }

    return {
      assistantId: caseData.assistantId || '',
      vectorStoreId: caseData.vectorStoreId || undefined,
    };
  }

  /**
   * Generate contextual suggestions based on case data
   */
  private generateContextualSuggestions(caseData: any): string[] {
    const suggestions: string[] = [];

    // Base suggestions for all cases
    const baseSuggestions = [
      'What are the main legal issues in this case?',
      'Summarize the key facts and evidence',
      'What legal precedents are relevant to this case?',
      'What are the next procedural steps?',
    ];

    // Case type specific suggestions
    const typeSuggestions = {
      CIVIL: [
        'What is the cause of action and relief sought?',
        'Are there any preliminary objections to consider?',
        'What evidence is needed to prove the claim?',
      ],
      CRIMINAL: [
        'What are the charges and elements to prove?',
        'What constitutional rights are at stake?',
        'What is the burden of proof required?',
      ],
      COMMERCIAL: [
        'What are the contractual obligations in dispute?',
        'Are there any jurisdictional issues?',
        'What commercial law principles apply?',
      ],
      FAMILY: [
        'What are the custody and maintenance considerations?',
        'What family law provisions are applicable?',
        "Are there any children's rights issues?",
      ],
      CONSTITUTIONAL: [
        'What constitutional provisions are being challenged?',
        'What is the public interest in this matter?',
        'What constitutional principles are at stake?',
      ],
    };

    // Status specific suggestions
    const statusSuggestions = {
      PLAINT_FILED: [
        'How should service of process be effected?',
        "What are the defendant's response options?",
      ],
      DEFENCE_FILED: [
        'Are there issues with the defence pleadings?',
        'What is the next case management step?',
      ],
      HEARING_SCHEDULED: [
        'What evidence should be prepared for hearing?',
        'What legal arguments should be emphasized?',
      ],
    };

    // Add base suggestions
    suggestions.push(...baseSuggestions);

    // Add case type specific suggestions
    if (caseData.type && typeSuggestions[caseData.type]) {
      suggestions.push(...typeSuggestions[caseData.type]);
    }

    // Add status specific suggestions
    if (caseData.status && statusSuggestions[caseData.status]) {
      suggestions.push(...statusSuggestions[caseData.status]);
    }

    // Add dynamic suggestions based on case content
    if (caseData.legalIssues) {
      suggestions.push('Analyze the legal issues identified in this case');
    }

    if (caseData.facts) {
      suggestions.push('What legal principles apply to these facts?');
    }

    // Return shuffled subset of suggestions
    return this.shuffleArray(suggestions).slice(0, 6);
  }

  /**
   * Validate case access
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
   * Utility method to shuffle array
   */
  private shuffleArray<T>(array: T[]): T[] {
    const shuffled = [...array];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled;
  }
}
