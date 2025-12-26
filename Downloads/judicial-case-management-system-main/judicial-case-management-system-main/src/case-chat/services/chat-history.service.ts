import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  sources?: Array<{
    id: string;
    type: string;
    title: string;
    snippet: string;
    confidence?: number;
  }>;
  timestamp: Date;
  tokensUsed?: number;
}

export interface ChatSessionSummary {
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

@Injectable()
export class ChatHistoryService {
  private readonly logger = new Logger(ChatHistoryService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Create a new chat session
   */
  async createSession(
    caseId: string,
    userId: string,
    title?: string,
  ): Promise<string> {
    try {
      // Verify case exists and user has access
      await this.validateCaseAccess(caseId, userId);

      const session = await this.prisma.chatSession.create({
        data: {
          caseId,
          userId,
          title: title || this.generateSessionTitle(),
          messages: [],
          totalMessages: 0,
          tokensUsed: 0,
          isActive: true,
        },
      });

      this.logger.debug(
        `Created chat session ${session.id} for case ${caseId}`,
      );

      return session.id;
    } catch (error) {
      this.logger.error(
        `Failed to create chat session: ${error.message}`,
        error.stack,
      );
      throw new Error(`Failed to create chat session: ${error.message}`);
    }
  }

  /**
   * Get chat sessions for a case
   */
  async getCaseSessions(
    caseId: string,
    userId: string,
    page: number = 1,
    limit: number = 10,
    search?: string,
  ): Promise<{ sessions: ChatSessionSummary[]; total: number; pages: number }> {
    try {
      await this.validateCaseAccess(caseId, userId);

      const skip = (page - 1) * limit;

      const where: any = {
        caseId,
        userId,
      };

      if (search) {
        where.OR = [{ title: { contains: search, mode: 'insensitive' } }];
      }

      const [sessions, total] = await Promise.all([
        this.prisma.chatSession.findMany({
          where,
          orderBy: { updatedAt: 'desc' },
          skip,
          take: limit,
        }),
        this.prisma.chatSession.count({ where }),
      ]);

      const sessionSummaries: ChatSessionSummary[] = sessions.map((session) => {
        const messages = Array.isArray(session.messages)
          ? session.messages
          : [];
        const lastMessage =
          messages.length > 0 ? messages[messages.length - 1] : null;

        return {
          id: session.id,
          caseId: session.caseId,
          userId: session.userId,
          title: session.title || undefined,
          totalMessages: session.totalMessages,
          tokensUsed: session.tokensUsed,
          isActive: session.isActive,
          createdAt: session.createdAt,
          updatedAt: session.updatedAt,
          lastMessage:
            lastMessage &&
            typeof lastMessage === 'object' &&
            lastMessage !== null
              ? {
                  role: (lastMessage as any).role,
                  content: this.truncateContent(
                    (lastMessage as any).content,
                    100,
                  ),
                  timestamp: new Date((lastMessage as any).timestamp),
                }
              : undefined,
        };
      });

      return {
        sessions: sessionSummaries,
        total,
        pages: Math.ceil(total / limit),
      };
    } catch (error) {
      this.logger.error(
        `Failed to get chat sessions: ${error.message}`,
        error.stack,
      );
      throw new Error(`Failed to get chat sessions: ${error.message}`);
    }
  }

  /**
   * Get chat history for a session
   */
  async getSessionHistory(
    sessionId: string,
    userId: string,
    limit: number = 50,
    before?: string,
  ): Promise<{
    messages: ChatMessage[];
    hasMore: boolean;
    nextCursor?: string;
  }> {
    try {
      const session = await this.prisma.chatSession.findUnique({
        where: { id: sessionId },
      });

      if (!session) {
        throw new NotFoundException(`Session ${sessionId} not found`);
      }

      if (session.userId !== userId) {
        throw new Error('Access denied to this chat session');
      }

      const messages = Array.isArray(session.messages) ? session.messages : [];

      let filteredMessages = messages;
      if (before) {
        const beforeIndex = messages.findIndex(
          (msg) => (msg as any)?.id === before,
        );
        if (beforeIndex > 0) {
          filteredMessages = messages.slice(0, beforeIndex);
        }
      }

      // Get the most recent messages up to limit
      const recentMessages = filteredMessages.slice(-limit);
      const hasMore = filteredMessages.length > limit;
      const nextCursor = hasMore ? (recentMessages[0] as any)?.id : undefined;

      const formattedMessages: ChatMessage[] = recentMessages.map((msg) => {
        const message = msg as any;
        return {
          id: message.id,
          role: message.role,
          content: message.content,
          sources: message.sources || [],
          timestamp: new Date(message.timestamp),
          tokensUsed: message.tokensUsed,
        };
      });

      return {
        messages: formattedMessages,
        hasMore,
        nextCursor,
      };
    } catch (error) {
      this.logger.error(
        `Failed to get session history: ${error.message}`,
        error.stack,
      );
      throw new Error(`Failed to get session history: ${error.message}`);
    }
  }

  /**
   * Add a message to a chat session
   */
  async addMessage(
    sessionId: string,
    role: 'user' | 'assistant',
    content: string,
    sources?: Array<{
      id: string;
      type: string;
      title: string;
      snippet: string;
      confidence?: number;
    }>,
    tokensUsed?: number,
  ): Promise<string> {
    try {
      const session = await this.prisma.chatSession.findUnique({
        where: { id: sessionId },
      });

      if (!session) {
        throw new NotFoundException(`Session ${sessionId} not found`);
      }

      const messageId = this.generateMessageId();
      const timestamp = new Date();

      const newMessage = {
        id: messageId,
        role,
        content,
        sources: sources || [],
        timestamp,
        tokensUsed: tokensUsed || 0,
      };

      const currentMessages = Array.isArray(session.messages)
        ? session.messages
        : [];
      const updatedMessages = [...currentMessages, newMessage];

      // Update session with new message
      await this.prisma.chatSession.update({
        where: { id: sessionId },
        data: {
          messages: updatedMessages,
          totalMessages: updatedMessages.length,
          tokensUsed: session.tokensUsed + (tokensUsed || 0),
          updatedAt: timestamp,
          // Update session title if this is the first user message
          title:
            session.totalMessages === 0 && role === 'user'
              ? this.generateTitleFromMessage(content)
              : session.title,
        },
      });

      this.logger.debug(`Added ${role} message to session ${sessionId}`);

      return messageId;
    } catch (error) {
      this.logger.error(`Failed to add message: ${error.message}`, error.stack);
      throw new Error(`Failed to add message: ${error.message}`);
    }
  }

  /**
   * Update session title
   */
  async updateSessionTitle(
    sessionId: string,
    userId: string,
    title: string,
  ): Promise<void> {
    try {
      const session = await this.prisma.chatSession.findUnique({
        where: { id: sessionId },
      });

      if (!session) {
        throw new NotFoundException(`Session ${sessionId} not found`);
      }

      if (session.userId !== userId) {
        throw new Error('Access denied to this chat session');
      }

      await this.prisma.chatSession.update({
        where: { id: sessionId },
        data: { title },
      });

      this.logger.debug(`Updated title for session ${sessionId}`);
    } catch (error) {
      this.logger.error(
        `Failed to update session title: ${error.message}`,
        error.stack,
      );
      throw new Error(`Failed to update session title: ${error.message}`);
    }
  }

  /**
   * Archive/deactivate a chat session
   */
  async archiveSession(sessionId: string, userId: string): Promise<void> {
    try {
      const session = await this.prisma.chatSession.findUnique({
        where: { id: sessionId },
      });

      if (!session) {
        throw new NotFoundException(`Session ${sessionId} not found`);
      }

      if (session.userId !== userId) {
        throw new Error('Access denied to this chat session');
      }

      await this.prisma.chatSession.update({
        where: { id: sessionId },
        data: { isActive: false },
      });

      this.logger.debug(`Archived session ${sessionId}`);
    } catch (error) {
      this.logger.error(
        `Failed to archive session: ${error.message}`,
        error.stack,
      );
      throw new Error(`Failed to archive session: ${error.message}`);
    }
  }

  /**
   * Delete a chat session permanently
   */
  async deleteSession(sessionId: string, userId: string): Promise<void> {
    try {
      const session = await this.prisma.chatSession.findUnique({
        where: { id: sessionId },
      });

      if (!session) {
        throw new NotFoundException(`Session ${sessionId} not found`);
      }

      if (session.userId !== userId) {
        throw new Error('Access denied to this chat session');
      }

      await this.prisma.chatSession.delete({
        where: { id: sessionId },
      });

      this.logger.debug(`Deleted session ${sessionId}`);
    } catch (error) {
      this.logger.error(
        `Failed to delete session: ${error.message}`,
        error.stack,
      );
      throw new Error(`Failed to delete session: ${error.message}`);
    }
  }

  /**
   * Get session statistics for a case
   */
  async getCaseSessionStats(
    caseId: string,
    userId: string,
  ): Promise<{
    totalSessions: number;
    activeSessions: number;
    totalMessages: number;
    totalTokensUsed: number;
  }> {
    try {
      await this.validateCaseAccess(caseId, userId);

      const sessions = await this.prisma.chatSession.findMany({
        where: { caseId, userId },
        select: {
          isActive: true,
          totalMessages: true,
          tokensUsed: true,
        },
      });

      const totalSessions = sessions.length;
      const activeSessions = sessions.filter((s) => s.isActive).length;
      const totalMessages = sessions.reduce(
        (sum, s) => sum + s.totalMessages,
        0,
      );
      const totalTokensUsed = sessions.reduce(
        (sum, s) => sum + s.tokensUsed,
        0,
      );

      return {
        totalSessions,
        activeSessions,
        totalMessages,
        totalTokensUsed,
      };
    } catch (error) {
      this.logger.error(
        `Failed to get session stats: ${error.message}`,
        error.stack,
      );
      throw new Error(`Failed to get session stats: ${error.message}`);
    }
  }

  /**
   * Search messages across all sessions for a case
   */
  async searchMessages(
    caseId: string,
    userId: string,
    query: string,
    limit: number = 20,
  ): Promise<
    Array<{
      sessionId: string;
      sessionTitle?: string;
      message: ChatMessage;
    }>
  > {
    try {
      await this.validateCaseAccess(caseId, userId);

      const sessions = await this.prisma.chatSession.findMany({
        where: { caseId, userId },
        select: {
          id: true,
          title: true,
          messages: true,
        },
      });

      const results: Array<{
        sessionId: string;
        sessionTitle?: string;
        message: ChatMessage;
      }> = [];

      const queryLower = query.toLowerCase();

      for (const session of sessions) {
        const messages = Array.isArray(session.messages)
          ? session.messages
          : [];

        for (const message of messages) {
          const msgData = message as any;
          if (
            msgData &&
            msgData.content &&
            msgData.content.toLowerCase().includes(queryLower)
          ) {
            results.push({
              sessionId: session.id,
              sessionTitle: session.title || undefined,
              message: {
                id: msgData.id,
                role: msgData.role,
                content: msgData.content,
                sources: msgData.sources || [],
                timestamp: new Date(msgData.timestamp),
                tokensUsed: msgData.tokensUsed,
              },
            });

            if (results.length >= limit) {
              break;
            }
          }
        }

        if (results.length >= limit) {
          break;
        }
      }

      return results.sort(
        (a, b) => b.message.timestamp.getTime() - a.message.timestamp.getTime(),
      );
    } catch (error) {
      this.logger.error(
        `Failed to search messages: ${error.message}`,
        error.stack,
      );
      throw new Error(`Failed to search messages: ${error.message}`);
    }
  }

  /**
   * Private helper methods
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
      },
    });

    if (!caseData) {
      throw new NotFoundException('Case not found');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });

    const hasAccess =
      caseData.judgeId === userId ||
      caseData.createdBy === userId ||
      (user && ['ADMIN', 'REGISTRAR'].includes(user.role));

    if (!hasAccess) {
      throw new Error('Access denied to this case');
    }
  }

  private generateSessionTitle(): string {
    const titles = [
      'New Chat Session',
      'Case Discussion',
      'Legal Inquiry',
      'Case Analysis',
      'Document Review',
    ];
    return titles[Math.floor(Math.random() * titles.length)];
  }

  private generateTitleFromMessage(content: string): string {
    // Create a title from the first message
    const words = content.trim().split(/\s+/).slice(0, 6);
    let title = words.join(' ');

    if (content.length > 30) {
      title += '...';
    }

    return title || 'New Chat';
  }

  private generateMessageId(): string {
    return `msg_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  private truncateContent(content: string, maxLength: number): string {
    if (content.length <= maxLength) return content;
    return content.substring(0, maxLength) + '...';
  }
}
