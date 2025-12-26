import { Injectable, Logger } from '@nestjs/common';
import { OpenAI } from 'openai';
import { PrismaService } from '../../database/prisma.service';

export interface CreateThreadParams {
  caseId: string;
  userId: string;
  initialMessage?: {
    role: 'user';
    content: string;
  };
  metadata?: Record<string, string>;
}

export interface ThreadInfo {
  id: string;
  object: string;
  created_at: number;
  metadata?: Record<string, string>;
  tool_resources?: Record<string, any>;
  dbThreadId?: string; // Our database thread ID
}

export interface MessageInfo {
  id: string;
  object: string;
  created_at: number;
  thread_id: string;
  role: 'user' | 'assistant';
  content: Array<{
    type: string;
    text?: {
      value: string;
      annotations: any[];
    };
    [key: string]: any;
  }>;
  assistant_id?: string;
  run_id?: string;
  file_ids?: string[];
  metadata?: Record<string, string>;
}

export interface RunInfo {
  id: string;
  object: string;
  created_at: number;
  assistant_id: string;
  thread_id: string;
  status: string;
  started_at?: number;
  expires_at?: number;
  cancelled_at?: number;
  failed_at?: number;
  completed_at?: number;
  last_error?: {
    code: string;
    message: string;
  };
  model: string;
  instructions: string;
  tools: any[];
  metadata?: Record<string, string>;
  usage?: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
}

export interface StreamingOptions {
  onEvent?: (event: any) => void;
  onMessage?: (delta: string) => void;
  onCompleted?: (run: RunInfo) => void;
  onError?: (error: Error) => void;
}

@Injectable()
export class ThreadService {
  private readonly logger = new Logger(ThreadService.name);
  private readonly openai: OpenAI;

  constructor(private readonly prisma: PrismaService) {
    this.openai = new OpenAI({
      apiKey: process.env.OPENAI_API_KEY,
    });
  }

  /**
   * Create a new thread for conversation
   */
  async createThread(params: CreateThreadParams): Promise<ThreadInfo> {
    const { caseId, userId, initialMessage, metadata } = params;

    try {
      this.logger.debug(`Creating thread for case ${caseId}, user ${userId}`);

      // Prepare thread creation payload
      const createPayload: any = {
        metadata: {
          caseId,
          userId,
          createdBy: 'judicial-case-management-system',
          ...metadata,
        },
      };

      // Add initial message if provided
      if (initialMessage) {
        createPayload.messages = [initialMessage];
      }

      const thread = await this.openai.beta.threads.create(createPayload);

      // Store thread in database
      const dbThread = await this.prisma.thread.create({
        data: {
          openaiThreadId: thread.id,
          caseId: caseId,
          userId: userId,
          metadata: thread.metadata || {},
          status: 'active',
          isArchived: false,
          messageCount: initialMessage ? 1 : 0,
          lastActivityAt: new Date(),
          createdBy: userId,
        },
      });

      this.logger.log(
        `Thread created successfully: ${thread.id} (DB: ${dbThread.id}) for case ${caseId}`,
      );

      return {
        id: thread.id,
        object: thread.object,
        created_at: thread.created_at,
        dbThreadId: dbThread.id,
        metadata: thread.metadata || {},
        tool_resources: thread.tool_resources || {},
      };
    } catch (error) {
      this.logger.error(
        `Failed to create thread for case ${caseId}: ${error.message}`,
        error.stack,
      );
      throw new Error(`Thread creation failed: ${error.message}`);
    }
  }

  /**
   * Retrieve thread information
   */
  async getThread(threadId: string): Promise<ThreadInfo> {
    try {
      this.logger.debug(`Retrieving thread ${threadId}`);

      // Get from OpenAI
      const thread = await this.openai.beta.threads.retrieve(threadId);

      // Get database thread record
      let dbThreadId: string | undefined;
      try {
        const dbThread = await this.prisma.thread.findUnique({
          where: { openaiThreadId: threadId },
          select: { id: true },
        });
        dbThreadId = dbThread?.id;
      } catch (dbError) {
        this.logger.warn(
          `Failed to get database thread for ${threadId}: ${dbError.message}`,
        );
      }

      return {
        id: thread.id,
        object: thread.object,
        created_at: thread.created_at,
        metadata: thread.metadata || {},
        tool_resources: thread.tool_resources || {},
        dbThreadId,
      };
    } catch (error) {
      this.logger.error(
        `Failed to retrieve thread ${threadId}: ${error.message}`,
        error.stack,
      );
      throw new Error(`Thread retrieval failed: ${error.message}`);
    }
  }

  /**
   * Update thread metadata
   */
  async updateThread(
    threadId: string,
    updates: {
      metadata?: Record<string, string>;
      tool_resources?: Record<string, any>;
    },
  ): Promise<ThreadInfo> {
    try {
      this.logger.debug(`Updating thread ${threadId}`);

      const thread = await this.openai.beta.threads.update(threadId, updates);

      this.logger.log(`Thread updated successfully: ${threadId}`);

      return {
        id: thread.id,
        object: thread.object,
        created_at: thread.created_at,
        metadata: thread.metadata || {},
        tool_resources: thread.tool_resources || {},
      };
    } catch (error) {
      this.logger.error(
        `Failed to update thread ${threadId}: ${error.message}`,
        error.stack,
      );
      throw new Error(`Thread update failed: ${error.message}`);
    }
  }

  /**
   * Delete a thread
   */
  async deleteThread(threadId: string): Promise<boolean> {
    try {
      this.logger.debug(`Deleting thread ${threadId}`);

      // Delete from OpenAI
      const response = await this.openai.beta.threads.delete(threadId);

      const success = response.deleted === true;

      // Delete from database if OpenAI deletion succeeded
      if (success) {
        try {
          await this.prisma.thread.deleteMany({
            where: { openaiThreadId: threadId },
          });
          this.logger.log(
            `Thread deleted successfully from both OpenAI and database: ${threadId}`,
          );
        } catch (dbError) {
          this.logger.warn(
            `Failed to delete thread from database: ${dbError.message}`,
          );
          // Still return true since OpenAI deletion succeeded
        }
      } else {
        this.logger.warn(`Thread deletion may have failed: ${threadId}`);
      }

      return success;
    } catch (error) {
      this.logger.error(
        `Failed to delete thread ${threadId}: ${error.message}`,
        error.stack,
      );
      throw new Error(`Thread deletion failed: ${error.message}`);
    }
  }

  /**
   * Get thread by database ID
   */
  async getThreadByDbId(dbThreadId: string): Promise<ThreadInfo | null> {
    try {
      const dbThread = await this.prisma.thread.findUnique({
        where: { id: dbThreadId },
        select: { openaiThreadId: true },
      });

      if (!dbThread) {
        return null;
      }

      return this.getThread(dbThread.openaiThreadId);
    } catch (error) {
      this.logger.error(
        `Failed to get thread by DB ID ${dbThreadId}: ${error.message}`,
      );
      return null;
    }
  }

  /**
   * Get threads for a case
   */
  async getThreadsForCase(
    caseId: string,
    limit: number = 50,
  ): Promise<
    Array<{
      dbThread: any;
      openaiThread?: ThreadInfo;
    }>
  > {
    try {
      const dbThreads = await this.prisma.thread.findMany({
        where: { caseId },
        orderBy: { lastActivityAt: 'desc' },
        take: limit,
        include: {
          creator: { select: { fullName: true, email: true } },
          _count: { select: { conversationUsage: true } },
        },
      });

      const threadsWithOpenAI = await Promise.allSettled(
        dbThreads.map(async (dbThread) => {
          try {
            const openaiThread = await this.getThread(dbThread.openaiThreadId);
            return { dbThread, openaiThread };
          } catch {
            return { dbThread, openaiThread: undefined };
          }
        }),
      );

      return threadsWithOpenAI
        .filter(
          (result): result is PromiseFulfilledResult<any> =>
            result.status === 'fulfilled',
        )
        .map((result) => result.value);
    } catch (error) {
      this.logger.error(
        `Failed to get threads for case ${caseId}: ${error.message}`,
      );
      throw error;
    }
  }

  /**
   * Archive old threads
   */
  async archiveOldThreads(daysOld: number = 30): Promise<number> {
    try {
      const cutoffDate = new Date();
      cutoffDate.setDate(cutoffDate.getDate() - daysOld);

      const result = await this.prisma.thread.updateMany({
        where: {
          lastActivityAt: { lt: cutoffDate },
          isArchived: false,
        },
        data: {
          isArchived: true,
          status: 'archived',
          updatedAt: new Date(),
        },
      });

      this.logger.log(
        `Archived ${result.count} old threads (older than ${daysOld} days)`,
      );
      return result.count;
    } catch (error) {
      this.logger.error(`Failed to archive old threads: ${error.message}`);
      throw error;
    }
  }

  /**
   * Add a message to a thread
   */
  async addMessage(
    threadId: string,
    role: 'user' | 'assistant',
    content: string,
    metadata?: Record<string, string>,
  ): Promise<MessageInfo> {
    try {
      this.logger.debug(`Adding ${role} message to thread ${threadId}`);

      const message = await this.openai.beta.threads.messages.create(threadId, {
        role,
        content,
        metadata,
      });

      // Update database thread statistics
      try {
        await this.prisma.thread.updateMany({
          where: { openaiThreadId: threadId },
          data: {
            messageCount: { increment: 1 },
            lastMessageAt: new Date(),
            lastActivityAt: new Date(),
          },
        });
      } catch (dbError) {
        this.logger.warn(
          `Failed to update thread statistics: ${dbError.message}`,
        );
        // Continue anyway - message was added to OpenAI
      }

      this.logger.log(`Message added to thread: ${message.id}`);

      return this.formatMessageInfo(message);
    } catch (error) {
      this.logger.error(
        `Failed to add message to thread ${threadId}: ${error.message}`,
        error.stack,
      );
      throw new Error(`Message creation failed: ${error.message}`);
    }
  }

  /**
   * Get messages from a thread
   */
  async getMessages(
    threadId: string,
    options: {
      limit?: number;
      order?: 'asc' | 'desc';
      after?: string;
      before?: string;
      run_id?: string;
    } = {},
  ): Promise<{
    messages: MessageInfo[];
    has_more: boolean;
    first_id?: string;
    last_id?: string;
  }> {
    try {
      this.logger.debug(`Retrieving messages from thread ${threadId}`);

      const response = await this.openai.beta.threads.messages.list(threadId, {
        limit: options.limit || 20,
        order: options.order || 'desc',
        after: options.after,
        before: options.before,
        run_id: options.run_id,
      });

      const messages = response.data.map((message) =>
        this.formatMessageInfo(message),
      );

      return {
        messages,
        has_more: response.has_more,
        first_id: (response as any).first_id || undefined,
        last_id: (response as any).last_id || undefined,
      };
    } catch (error) {
      this.logger.error(
        `Failed to retrieve messages from thread ${threadId}: ${error.message}`,
        error.stack,
      );
      throw new Error(`Message retrieval failed: ${error.message}`);
    }
  }

  /**
   * Run an assistant on a thread
   */
  async runAssistant(
    threadId: string,
    assistantId: string,
    options: {
      instructions?: string;
      additional_instructions?: string;
      additional_messages?: Array<{
        role: 'user' | 'assistant';
        content: string;
      }>;
      tools?: any[];
      metadata?: Record<string, string>;
    } = {},
  ): Promise<RunInfo> {
    try {
      this.logger.debug(
        `Running assistant ${assistantId} on thread ${threadId}`,
      );

      const runPayload: any = {
        assistant_id: assistantId,
        ...options,
      };

      const run = await this.openai.beta.threads.runs.create(
        threadId,
        runPayload,
      );

      this.logger.log(`Assistant run started: ${run.id}`);

      return this.formatRunInfo(run);
    } catch (error) {
      this.logger.error(
        `Failed to run assistant ${assistantId} on thread ${threadId}: ${error.message}`,
        error.stack,
      );
      throw new Error(`Assistant run failed: ${error.message}`);
    }
  }

  /**
   * Run assistant with streaming
   */
  async runAssistantStream(
    threadId: string,
    assistantId: string,
    options: {
      instructions?: string;
      additional_instructions?: string;
      additional_messages?: Array<{
        role: 'user' | 'assistant';
        content: string;
      }>;
      tools?: any[];
      metadata?: Record<string, string>;
    } = {},
    streamingOptions?: StreamingOptions,
  ): Promise<void> {
    try {
      this.logger.debug(
        `Running assistant ${assistantId} on thread ${threadId} with streaming`,
      );

      const runPayload: any = {
        assistant_id: assistantId,
        ...options,
      };

      const stream = this.openai.beta.threads.runs.stream(threadId, runPayload);

      let fullContent = '';
      const currentRun: any = null;

      // Wrap stream in Promise to properly await completion
      await new Promise<void>((resolve, reject) => {
        stream
          .on('textCreated', () => {
            this.logger.debug('Assistant started typing...');
          })
          .on('textDelta', (textDelta) => {
            const deltaContent = textDelta.value || '';
            fullContent += deltaContent;
            if (streamingOptions?.onMessage) {
              streamingOptions.onMessage(deltaContent);
            }
          })
          .on('toolCallCreated', (toolCall) => {
            this.logger.debug(`Assistant started using ${toolCall.type} tool`);
          })
          .on('toolCallDelta', (toolCallDelta) => {
            if (toolCallDelta.type === 'code_interpreter') {
              if (toolCallDelta.code_interpreter?.input) {
                this.logger.debug('Assistant is writing code...');
              }
              if (toolCallDelta.code_interpreter?.outputs) {
                this.logger.debug('Assistant executed code');
              }
            }
          })
          .on('runStepDone', (runStep: any) => {
            this.logger.debug(`Run step completed: ${runStep.id}`);
          })
          .on('end', () => {
            this.logger.log(`Assistant stream ended`);
            // Get the current run from the stream
            if (streamingOptions?.onCompleted) {
              const streamRun = stream.currentRun();
              if (streamRun) {
                streamingOptions.onCompleted(streamRun as any);
              }
            }
            resolve();
          })
          .on('error', (error) => {
            this.logger.error(`Streaming error: ${error.message}`);
            if (streamingOptions?.onError) {
              streamingOptions.onError(error);
            }
            reject(error);
          })
          .on('event', (event) => {
            if (streamingOptions?.onEvent) {
              streamingOptions.onEvent(event);
            }
          });
      });
    } catch (error) {
      this.logger.error(
        `Failed to run streaming assistant ${assistantId} on thread ${threadId}: ${error.message}`,
        error.stack,
      );
      throw new Error(`Streaming assistant run failed: ${error.message}`);
    }
  }

  /**
   * Create thread and run assistant in one step
   */
  async createThreadAndRun(
    assistantId: string,
    params: {
      caseId: string;
      userId: string;
      messages: Array<{
        role: 'user' | 'assistant';
        content: string;
      }>;
      instructions?: string;
      tools?: any[];
      metadata?: Record<string, string>;
    },
  ): Promise<{ thread: ThreadInfo; run: RunInfo }> {
    try {
      this.logger.debug(`Creating thread and running assistant ${assistantId}`);

      const { caseId, userId, messages, instructions, tools, metadata } =
        params;

      const runPayload: any = {
        assistant_id: assistantId,
        thread: {
          messages,
          metadata: {
            caseId,
            userId,
            createdBy: 'judicial-case-management-system',
            ...metadata,
          },
        },
      };

      if (instructions) {
        runPayload.instructions = instructions;
      }

      if (tools) {
        runPayload.tools = tools;
      }

      const run = await this.openai.beta.threads.createAndRun(runPayload);

      this.logger.log(
        `Thread created and assistant run started: ${run.thread_id}, run: ${run.id}`,
      );

      // Get thread details
      const thread = await this.getThread(run.thread_id);

      return {
        thread,
        run: this.formatRunInfo(run),
      };
    } catch (error) {
      this.logger.error(
        `Failed to create thread and run assistant ${assistantId}: ${error.message}`,
        error.stack,
      );
      throw new Error(`Create thread and run failed: ${error.message}`);
    }
  }

  /**
   * Get run status
   */
  async getRunStatus(threadId: string, runId: string): Promise<RunInfo> {
    try {
      this.logger.debug(`Getting run status: thread ${threadId}, run ${runId}`);

      const run = await (this.openai.beta.threads.runs.retrieve as any)(
        threadId,
        runId,
      );

      return this.formatRunInfo(run);
    } catch (error) {
      this.logger.error(
        `Failed to get run status ${runId}: ${error.message}`,
        error.stack,
      );
      throw new Error(`Run status retrieval failed: ${error.message}`);
    }
  }

  /**
   * Cancel a run
   */
  async cancelRun(threadId: string, runId: string): Promise<RunInfo> {
    try {
      this.logger.debug(`Cancelling run: thread ${threadId}, run ${runId}`);

      const run = await (this.openai.beta.threads.runs.cancel as any)(
        threadId,
        runId,
      );

      this.logger.log(`Run cancelled: ${runId}`);

      return this.formatRunInfo(run);
    } catch (error) {
      this.logger.error(
        `Failed to cancel run ${runId}: ${error.message}`,
        error.stack,
      );
      throw new Error(`Run cancellation failed: ${error.message}`);
    }
  }

  /**
   * Wait for run completion
   */
  async waitForRunCompletion(
    threadId: string,
    runId: string,
    options: {
      timeout?: number; // milliseconds
      pollInterval?: number; // milliseconds
    } = {},
  ): Promise<RunInfo> {
    const timeout = options.timeout || 300000; // 5 minutes default
    const pollInterval = options.pollInterval || 1000; // 1 second default

    const startTime = Date.now();

    while (Date.now() - startTime < timeout) {
      const run = await this.getRunStatus(threadId, runId);

      if (
        ['completed', 'failed', 'cancelled', 'expired'].includes(run.status)
      ) {
        return run;
      }

      // Wait before polling again
      await new Promise((resolve) => setTimeout(resolve, pollInterval));
    }

    throw new Error(`Run ${runId} did not complete within timeout`);
  }

  /**
   * Format message response to consistent interface
   */
  private formatMessageInfo(message: any): MessageInfo {
    return {
      id: message.id,
      object: message.object,
      created_at: message.created_at,
      thread_id: message.thread_id,
      role: message.role,
      content: message.content || [],
      assistant_id: message.assistant_id,
      run_id: message.run_id,
      file_ids: message.file_ids || [],
      metadata: message.metadata || {},
    };
  }

  /**
   * Format run response to consistent interface
   */
  private formatRunInfo(run: any): RunInfo {
    return {
      id: run.id,
      object: run.object,
      created_at: run.created_at,
      assistant_id: run.assistant_id,
      thread_id: run.thread_id,
      status: run.status,
      started_at: run.started_at,
      expires_at: run.expires_at,
      cancelled_at: run.cancelled_at,
      failed_at: run.failed_at,
      completed_at: run.completed_at,
      last_error: run.last_error,
      model: run.model,
      instructions: run.instructions || '',
      tools: run.tools || [],
      metadata: run.metadata || {},
      usage: run.usage,
    };
  }
}
