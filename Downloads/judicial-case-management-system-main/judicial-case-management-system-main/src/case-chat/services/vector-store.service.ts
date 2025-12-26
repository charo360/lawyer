import { Injectable, Logger } from '@nestjs/common';
import { OpenAI } from 'openai';
import { PrismaService } from '../../database/prisma.service';

export interface CreateVectorStoreParams {
  caseId: string;
  name: string;
  fileIds?: string[];
  expiresAfter?: {
    anchor: 'last_active_at';
    days: number;
  };
}

export interface VectorStoreInfo {
  id: string;
  name: string;
  status: string;
  file_counts: {
    in_progress: number;
    completed: number;
    failed: number;
    cancelled: number;
    total: number;
  };
  usage_bytes: number;
  created_at: number;
  expires_after?: {
    anchor: string;
    days: number;
  };
  expires_at?: number;
  metadata?: Record<string, string>;
}

export interface VectorStoreFileInfo {
  id: string;
  object: string;
  usage_bytes: number;
  created_at: number;
  vector_store_id: string;
  status: string;
  last_error?: {
    code: string;
    message: string;
  };
}

export interface FileUploadResult {
  file_id: string;
  vector_store_file_id: string;
  status: string;
  usage_bytes: number;
}

@Injectable()
export class VectorStoreService {
  private readonly logger = new Logger(VectorStoreService.name);
  private readonly openai: OpenAI;

  constructor(private readonly prisma: PrismaService) {
    this.openai = new OpenAI({
      apiKey: process.env.OPENAI_API_KEY,
    });
  }

  /**
   * Create a new vector store for case documents
   */
  async createVectorStore(
    params: CreateVectorStoreParams,
  ): Promise<VectorStoreInfo> {
    const { caseId, name, fileIds, expiresAfter } = params;

    try {
      this.logger.debug(`Creating vector store for case ${caseId}: ${name}`);

      // Prepare creation payload
      const createPayload: any = {
        name,
        metadata: {
          caseId,
          createdBy: 'judicial-case-management-system',
          version: '1.0',
        },
      };

      // Add file IDs if provided
      if (fileIds && fileIds.length > 0) {
        createPayload.file_ids = fileIds;
        this.logger.debug(`Including ${fileIds.length} files in vector store`);
      }

      // Add expiration settings if provided
      if (expiresAfter) {
        createPayload.expires_after = expiresAfter;
      }

      const vectorStore = await this.openai.vectorStores.create(createPayload);

      this.logger.log(
        `Vector store created successfully: ${vectorStore.id} for case ${caseId}`,
      );

      return this.formatVectorStoreInfo(vectorStore);
    } catch (error) {
      this.logger.error(
        `Failed to create vector store for case ${caseId}: ${error.message}`,
        error.stack,
      );
      throw new Error(`Vector store creation failed: ${error.message}`);
    }
  }

  /**
   * Retrieve vector store information
   */
  async getVectorStore(vectorStoreId: string): Promise<VectorStoreInfo> {
    try {
      this.logger.debug(`Retrieving vector store ${vectorStoreId}`);

      const vectorStore =
        await this.openai.vectorStores.retrieve(vectorStoreId);

      return this.formatVectorStoreInfo(vectorStore);
    } catch (error) {
      this.logger.error(
        `Failed to retrieve vector store ${vectorStoreId}: ${error.message}`,
        error.stack,
      );
      throw new Error(`Vector store retrieval failed: ${error.message}`);
    }
  }

  /**
   * Update vector store (name, metadata, expiration)
   */
  async updateVectorStore(
    vectorStoreId: string,
    updates: {
      name?: string;
      expiresAfter?: { anchor: 'last_active_at'; days: number };
      metadata?: Record<string, string>;
    },
  ): Promise<VectorStoreInfo> {
    try {
      this.logger.debug(`Updating vector store ${vectorStoreId}`);

      const updatePayload: any = {};

      if (updates.name) {
        updatePayload.name = updates.name;
      }

      if (updates.expiresAfter) {
        updatePayload.expires_after = updates.expiresAfter;
      }

      if (updates.metadata) {
        updatePayload.metadata = updates.metadata;
      }

      const vectorStore = await this.openai.vectorStores.update(
        vectorStoreId,
        updatePayload,
      );

      this.logger.log(`Vector store updated successfully: ${vectorStoreId}`);

      return this.formatVectorStoreInfo(vectorStore);
    } catch (error) {
      this.logger.error(
        `Failed to update vector store ${vectorStoreId}: ${error.message}`,
        error.stack,
      );
      throw new Error(`Vector store update failed: ${error.message}`);
    }
  }

  /**
   * Delete a vector store
   */
  async deleteVectorStore(vectorStoreId: string): Promise<boolean> {
    try {
      this.logger.debug(`Deleting vector store ${vectorStoreId}`);

      const response = await this.openai.vectorStores.delete(vectorStoreId);

      const success = response.deleted === true;

      if (success) {
        this.logger.log(`Vector store deleted successfully: ${vectorStoreId}`);
      } else {
        this.logger.warn(
          `Vector store deletion may have failed: ${vectorStoreId}`,
        );
      }

      return success;
    } catch (error) {
      this.logger.error(
        `Failed to delete vector store ${vectorStoreId}: ${error.message}`,
        error.stack,
      );
      throw new Error(`Vector store deletion failed: ${error.message}`);
    }
  }

  /**
   * Upload a single file to vector store
   */
  async uploadFileToVectorStore(
    vectorStoreId: string,
    fileId: string,
  ): Promise<VectorStoreFileInfo> {
    try {
      this.logger.debug(
        `Adding file ${fileId} to vector store ${vectorStoreId}`,
      );

      const vectorStoreFile = await this.openai.vectorStores.files.create(
        vectorStoreId,
        { file_id: fileId },
      );

      this.logger.log(
        `File added to vector store: ${fileId} -> ${vectorStoreId}`,
      );

      return {
        id: vectorStoreFile.id,
        object: vectorStoreFile.object,
        usage_bytes: vectorStoreFile.usage_bytes,
        created_at: vectorStoreFile.created_at,
        vector_store_id: vectorStoreFile.vector_store_id,
        status: vectorStoreFile.status,
        last_error: vectorStoreFile.last_error
          ? {
              code: (vectorStoreFile.last_error as any).code || 'unknown',
              message:
                (vectorStoreFile.last_error as any).message || 'Unknown error',
            }
          : undefined,
      };
    } catch (error) {
      this.logger.error(
        `Failed to upload file ${fileId} to vector store ${vectorStoreId}: ${error.message}`,
        error.stack,
      );
      throw new Error(`File upload to vector store failed: ${error.message}`);
    }
  }

  /**
   * Upload multiple files to vector store using batch operation
   */
  async uploadFilesToVectorStoreBatch(
    vectorStoreId: string,
    fileIds: string[],
  ): Promise<{
    batch_id: string;
    status: string;
    file_counts: {
      in_progress: number;
      completed: number;
      failed: number;
      cancelled: number;
      total: number;
    };
  }> {
    try {
      this.logger.debug(
        `Batch uploading ${fileIds.length} files to vector store ${vectorStoreId}`,
      );

      const batch = await this.openai.vectorStores.fileBatches.create(
        vectorStoreId,
        { file_ids: fileIds },
      );

      this.logger.log(
        `Batch upload initiated: ${batch.id} for vector store ${vectorStoreId}`,
      );

      return {
        batch_id: batch.id,
        status: batch.status,
        file_counts: batch.file_counts,
      };
    } catch (error) {
      this.logger.error(
        `Failed to batch upload files to vector store ${vectorStoreId}: ${error.message}`,
        error.stack,
      );
      throw new Error(
        `Batch file upload to vector store failed: ${error.message}`,
      );
    }
  }

  /**
   * Get batch upload status
   */
  async getBatchUploadStatus(
    vectorStoreId: string,
    batchId: string,
  ): Promise<{
    id: string;
    status: string;
    file_counts: {
      in_progress: number;
      completed: number;
      failed: number;
      cancelled: number;
      total: number;
    };
    created_at: number;
  }> {
    try {
      this.logger.debug(
        `Getting batch status ${batchId} for vector store ${vectorStoreId}`,
      );

      const batch = await (
        this.openai.vectorStores.fileBatches.retrieve as any
      )(vectorStoreId, batchId);

      return {
        id: batch.id,
        status: batch.status,
        file_counts: batch.file_counts,
        created_at: batch.created_at,
      };
    } catch (error) {
      this.logger.error(
        `Failed to get batch status ${batchId}: ${error.message}`,
        error.stack,
      );
      throw new Error(`Batch status retrieval failed: ${error.message}`);
    }
  }

  /**
   * List all files in a vector store
   */
  async listVectorStoreFiles(
    vectorStoreId: string,
    options: {
      limit?: number;
      order?: 'asc' | 'desc';
      after?: string;
      before?: string;
      filter?: 'in_progress' | 'completed' | 'failed' | 'cancelled';
    } = {},
  ): Promise<{
    files: VectorStoreFileInfo[];
    has_more: boolean;
    first_id?: string;
    last_id?: string;
  }> {
    try {
      this.logger.debug(`Listing files in vector store ${vectorStoreId}`);

      const response = await this.openai.vectorStores.files.list(
        vectorStoreId,
        {
          limit: options.limit || 20,
          order: options.order || 'desc',
          after: options.after,
          before: options.before,
          filter: options.filter,
        },
      );

      const files = response.data.map((file) => ({
        id: file.id,
        object: file.object,
        usage_bytes: file.usage_bytes,
        created_at: file.created_at,
        vector_store_id: file.vector_store_id,
        status: file.status,
        last_error: file.last_error
          ? {
              code: (file.last_error as any).code || 'unknown',
              message: (file.last_error as any).message || 'Unknown error',
            }
          : undefined,
      }));

      return {
        files,
        has_more: response.has_more,
        first_id: (response as any).first_id,
        last_id: (response as any).last_id,
      };
    } catch (error) {
      this.logger.error(
        `Failed to list vector store files ${vectorStoreId}: ${error.message}`,
        error.stack,
      );
      throw new Error(`Vector store file listing failed: ${error.message}`);
    }
  }

  /**
   * Poll for vector store file status until completion or failure
   * Returns the final file status
   */
  async pollFileStatus(
    vectorStoreId: string,
    vectorStoreFileId: string,
    maxAttempts: number = 20,
    intervalMs: number = 3000,
  ): Promise<VectorStoreFileInfo> {
    try {
      this.logger.debug(
        `Polling status for file ${vectorStoreFileId} in vector store ${vectorStoreId}`,
      );

      // Add initial delay before first poll to allow OpenAI to index the file
      // This prevents 404 errors immediately after file upload
      const initialDelayMs = 2000; // 2 seconds
      this.logger.debug(
        `Waiting ${initialDelayMs}ms before first poll to allow OpenAI indexing...`,
      );
      await new Promise((resolve) => setTimeout(resolve, initialDelayMs));

      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
          // Get current file status
          const fileInfo = await this.getVectorStoreFileInfo(
            vectorStoreId,
            vectorStoreFileId,
          );

          this.logger.debug(
            `Poll attempt ${attempt}/${maxAttempts}: File ${vectorStoreFileId} status is ${fileInfo.status}`,
          );

          // Check if processing is complete
          if (
            fileInfo.status === 'completed' ||
            fileInfo.status === 'failed' ||
            fileInfo.status === 'cancelled'
          ) {
            this.logger.log(
              `File ${vectorStoreFileId} processing ${fileInfo.status}`,
            );

            if (fileInfo.status === 'failed') {
              this.logger.error(
                `Vector store file processing failed: ${vectorStoreFileId}`,
                JSON.stringify(fileInfo.last_error),
              );
            }

            return fileInfo;
          }
        } catch (error) {
          // Handle 404 errors gracefully - file may not be indexed yet
          if (
            error.message.includes('404') ||
            error.message.includes('No file found')
          ) {
            this.logger.debug(
              `File ${vectorStoreFileId} not yet indexed (attempt ${attempt}/${maxAttempts}), will retry...`,
            );

            // If we've tried many times and still getting 404, something is wrong
            if (attempt >= maxAttempts - 5) {
              this.logger.warn(
                `File ${vectorStoreFileId} still not found after ${attempt} attempts`,
              );
            }
          } else {
            // For other errors, log and potentially rethrow
            this.logger.error(
              `Error polling file ${vectorStoreFileId} (attempt ${attempt}/${maxAttempts}): ${error.message}`,
            );

            // If this is a persistent error (not 404), fail after several attempts
            if (attempt >= 5 && !error.message.includes('404')) {
              throw error;
            }
          }
        }

        // Wait before next poll with exponential backoff for retries
        if (attempt < maxAttempts) {
          // Exponential backoff: 3s, 4s, 5s, 6s, 8s, 10s, 12s, 15s, ...
          const backoffMs = Math.min(
            intervalMs + attempt * 500, // Increase by 500ms each attempt
            15000, // Cap at 15 seconds
          );

          this.logger.debug(
            `Waiting ${backoffMs}ms before next poll attempt...`,
          );
          await new Promise((resolve) => setTimeout(resolve, backoffMs));
        }
      }

      // Max attempts reached - try one final time to get status
      this.logger.warn(
        `Max polling attempts (${maxAttempts}) reached for file ${vectorStoreFileId}. Attempting final status check...`,
      );

      try {
        return await this.getVectorStoreFileInfo(
          vectorStoreId,
          vectorStoreFileId,
        );
      } catch (error) {
        this.logger.error(
          `Failed to retrieve final status for file ${vectorStoreFileId}: ${error.message}`,
        );

        // Return a fallback status indicating the file is likely still processing
        return {
          id: vectorStoreFileId,
          object: 'vector_store.file',
          usage_bytes: 0,
          created_at: Math.floor(Date.now() / 1000),
          vector_store_id: vectorStoreId,
          status: 'in_progress',
          last_error: {
            code: 'polling_timeout',
            message: `File polling timeout after ${maxAttempts} attempts: ${error.message}`,
          },
        };
      }
    } catch (error) {
      this.logger.error(
        `Failed to poll file status ${vectorStoreFileId}: ${error.message}`,
        error.stack,
      );
      throw new Error(`File status polling failed: ${error.message}`);
    }
  }

  /**
   * Get detailed information about a specific vector store file
   */
  async getVectorStoreFileInfo(
    vectorStoreId: string,
    vectorStoreFileId: string,
  ): Promise<VectorStoreFileInfo> {
    try {
      const file = await (this.openai.vectorStores.files.retrieve as any)(
        vectorStoreFileId,
        { vector_store_id: vectorStoreId },
      );

      return {
        id: file.id,
        object: file.object,
        usage_bytes: file.usage_bytes,
        created_at: file.created_at,
        vector_store_id: file.vector_store_id,
        status: file.status,
        last_error: file.last_error
          ? {
              code: file.last_error.code || 'unknown',
              message: file.last_error.message || 'Unknown error',
            }
          : undefined,
      };
    } catch (error) {
      // Provide more context about the error
      const errorMessage = error.message || 'Unknown error';
      const is404 =
        errorMessage.includes('404') || errorMessage.includes('No file found');

      if (is404) {
        this.logger.debug(
          `Vector store file ${vectorStoreFileId} not found (may still be indexing)`,
        );
      } else {
        this.logger.error(
          `Failed to retrieve vector store file ${vectorStoreFileId}: ${errorMessage}`,
          error.stack,
        );
      }

      // Re-throw with original error message for caller to handle
      throw new Error(errorMessage);
    }
  }

  /**
   * Remove a file from vector store
   */
  async removeFileFromVectorStore(
    vectorStoreId: string,
    fileId: string,
  ): Promise<boolean> {
    try {
      this.logger.debug(
        `Removing file ${fileId} from vector store ${vectorStoreId}`,
      );

      const response = await (this.openai.vectorStores.files.delete as any)(
        vectorStoreId,
        fileId,
      );

      const success = response.deleted === true;

      if (success) {
        this.logger.log(`File removed from vector store: ${fileId}`);
      } else {
        this.logger.warn(`File removal may have failed: ${fileId}`);
      }

      return success;
    } catch (error) {
      this.logger.error(
        `Failed to remove file ${fileId} from vector store ${vectorStoreId}: ${error.message}`,
        error.stack,
      );
      throw new Error(
        `File removal from vector store failed: ${error.message}`,
      );
    }
  }

  /**
   * Get vector store usage statistics
   */
  async getVectorStoreStats(vectorStoreId: string): Promise<{
    totalFiles: number;
    completedFiles: number;
    failedFiles: number;
    inProgressFiles: number;
    totalUsageBytes: number;
    averageFileSize: number;
    status: string;
  }> {
    try {
      const vectorStore = await this.getVectorStore(vectorStoreId);

      const totalFiles = vectorStore.file_counts.total;
      const averageFileSize =
        totalFiles > 0 ? vectorStore.usage_bytes / totalFiles : 0;

      return {
        totalFiles,
        completedFiles: vectorStore.file_counts.completed,
        failedFiles: vectorStore.file_counts.failed,
        inProgressFiles: vectorStore.file_counts.in_progress,
        totalUsageBytes: vectorStore.usage_bytes,
        averageFileSize: Math.round(averageFileSize),
        status: vectorStore.status,
      };
    } catch (error) {
      this.logger.error(
        `Failed to get vector store stats ${vectorStoreId}: ${error.message}`,
        error.stack,
      );
      throw new Error(`Vector store stats retrieval failed: ${error.message}`);
    }
  }

  /**
   * Format vector store response to consistent interface
   */
  private formatVectorStoreInfo(vectorStore: any): VectorStoreInfo {
    return {
      id: vectorStore.id,
      name: vectorStore.name,
      status: vectorStore.status,
      file_counts: vectorStore.file_counts || {
        in_progress: 0,
        completed: 0,
        failed: 0,
        cancelled: 0,
        total: 0,
      },
      usage_bytes: vectorStore.usage_bytes || 0,
      created_at: vectorStore.created_at,
      expires_after: vectorStore.expires_after,
      expires_at: vectorStore.expires_at,
      metadata: vectorStore.metadata || {},
    };
  }
}
