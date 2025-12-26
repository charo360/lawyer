import { Injectable, Logger } from '@nestjs/common';
import { ChunkInfo } from '../utils/pdf-chunker.util';
import { PrismaService } from 'src/database';

export interface ChunkProgress {
  chunkIndex: number;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  startPage: number;
  endPage: number;
  error?: string;
  retryCount?: number;
  startedAt?: Date;
  completedAt?: Date;
}

export interface DocumentProgress {
  documentId: string;
  totalChunks: number;
  completedChunks: number;
  failedChunks: number;
  progressPercentage: number;
  currentStage: string;
  chunkDetails: ChunkProgress[];
}

/**
 * Service for tracking document processing progress at chunk level
 * Manages progress state and emits WebSocket events for real-time updates
 */
@Injectable()
export class DocumentProgressService {
  private readonly logger = new Logger(DocumentProgressService.name);

  // In-memory cache for faster access during processing
  private progressCache = new Map<string, DocumentProgress>();

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Initialize progress tracking for a new document
   */
  async initializeProgress(
    documentId: string,
    chunks: ChunkInfo[],
  ): Promise<DocumentProgress> {
    this.logger.log(
      `Initializing progress tracking for document ${documentId} with ${chunks.length} chunks`,
    );

    const chunkDetails: ChunkProgress[] = chunks.map((chunk) => ({
      chunkIndex: chunk.chunkIndex,
      status: 'pending' as const,
      startPage: chunk.startPage,
      endPage: chunk.endPage,
      retryCount: 0,
    }));

    const progress: DocumentProgress = {
      documentId,
      totalChunks: chunks.length,
      completedChunks: 0,
      failedChunks: 0,
      progressPercentage: 0,
      currentStage: 'Initializing chunked processing',
      chunkDetails,
    };

    // Cache the progress
    this.progressCache.set(documentId, progress);

    // Update database
    await this.updateDatabaseProgress(documentId, progress);

    return progress;
  }

  /**
   * Mark a chunk as processing
   */
  async markChunkProcessing(
    documentId: string,
    chunkIndex: number,
  ): Promise<DocumentProgress> {
    const progress = await this.getProgress(documentId);

    const chunk = progress.chunkDetails[chunkIndex];
    if (chunk) {
      chunk.status = 'processing';
      chunk.startedAt = new Date();

      progress.currentStage = `Processing pages ${chunk.startPage}-${chunk.endPage} (chunk ${chunkIndex + 1}/${progress.totalChunks})`;
    }

    // Update cache and database
    this.progressCache.set(documentId, progress);
    await this.updateDatabaseProgress(documentId, progress);

    return progress;
  }

  /**
   * Mark a chunk as completed
   */
  async markChunkCompleted(
    documentId: string,
    chunkIndex: number,
  ): Promise<DocumentProgress> {
    const progress = await this.getProgress(documentId);

    const chunk = progress.chunkDetails[chunkIndex];
    if (chunk && chunk.status !== 'completed') {
      chunk.status = 'completed';
      chunk.completedAt = new Date();
      progress.completedChunks++;

      // Recalculate progress percentage
      progress.progressPercentage = Math.round(
        (progress.completedChunks / progress.totalChunks) * 100,
      );

      progress.currentStage = `Completed chunk ${chunkIndex + 1}/${progress.totalChunks} (${progress.progressPercentage}%)`;

      this.logger.debug(
        `Chunk ${chunkIndex} completed for document ${documentId}. Progress: ${progress.progressPercentage}%`,
      );
    }

    // Update cache and database
    this.progressCache.set(documentId, progress);
    await this.updateDatabaseProgress(documentId, progress);

    return progress;
  }

  /**
   * Mark a chunk as failed
   */
  async markChunkFailed(
    documentId: string,
    chunkIndex: number,
    error: string,
    retryCount: number = 0,
  ): Promise<DocumentProgress> {
    const progress = await this.getProgress(documentId);

    const chunk = progress.chunkDetails[chunkIndex];
    if (chunk) {
      chunk.status = 'failed';
      chunk.error = error;
      chunk.retryCount = retryCount;

      // Only increment failedChunks if this is the final failure (after max retries)
      const maxRetries = parseInt(process.env.CHUNK_RETRY_ATTEMPTS || '3', 10);
      if (retryCount >= maxRetries) {
        progress.failedChunks++;
        progress.currentStage = `Chunk ${chunkIndex + 1} failed after ${retryCount} retries`;
      } else {
        progress.currentStage = `Chunk ${chunkIndex + 1} failed, retrying (attempt ${retryCount + 1}/${maxRetries})`;
      }

      this.logger.warn(
        `Chunk ${chunkIndex} failed for document ${documentId}: ${error}`,
      );
    }

    // Update cache and database
    this.progressCache.set(documentId, progress);
    await this.updateDatabaseProgress(documentId, progress);

    return progress;
  }

  /**
   * Mark entire document processing as complete
   */
  async markDocumentCompleted(documentId: string): Promise<DocumentProgress> {
    const progress = await this.getProgress(documentId);

    progress.progressPercentage = 100;
    progress.currentStage = 'Processing completed';

    this.logger.log(
      `Document ${documentId} processing completed. Total chunks: ${progress.totalChunks}, Completed: ${progress.completedChunks}, Failed: ${progress.failedChunks}`,
    );

    // Update cache and database
    this.progressCache.set(documentId, progress);
    await this.updateDatabaseProgress(documentId, progress, 'COMPLETED');

    // Clear cache after completion
    this.clearProgressCache(documentId);

    return progress;
  }

  /**
   * Mark entire document processing as failed
   */
  async markDocumentFailed(
    documentId: string,
    reason: string,
  ): Promise<DocumentProgress> {
    const progress = await this.getProgress(documentId);

    progress.currentStage = `Processing failed: ${reason}`;

    this.logger.error(`Document ${documentId} processing failed: ${reason}`);

    // Update cache and database
    this.progressCache.set(documentId, progress);
    await this.updateDatabaseProgress(documentId, progress, 'FAILED', reason);

    // Clear cache after failure
    this.clearProgressCache(documentId);

    return progress;
  }

  /**
   * Get current progress for a document
   */
  async getProgress(documentId: string): Promise<DocumentProgress> {
    // Try cache first
    const cached = this.progressCache.get(documentId);
    if (cached) {
      return cached;
    }

    // Load from database
    const document = await this.prisma.document.findUnique({
      where: { id: documentId },
      select: {
        id: true,
        processingProgress: true,
        processingStage: true,
        chunkProcessingMetadata: true,
      },
    });

    if (!document || !document.chunkProcessingMetadata) {
      throw new Error(`Progress not found for document ${documentId}`);
    }

    const metadata = document.chunkProcessingMetadata as any;
    const progress: DocumentProgress = {
      documentId,
      totalChunks: metadata.totalChunks || 0,
      completedChunks: metadata.completedChunks || 0,
      failedChunks: metadata.failedChunks || 0,
      progressPercentage: document.processingProgress || 0,
      currentStage: document.processingStage || 'Unknown',
      chunkDetails: metadata.chunkDetails || [],
    };

    // Update cache
    this.progressCache.set(documentId, progress);

    return progress;
  }

  /**
   * Clear progress cache for a document
   */
  clearProgressCache(documentId: string): void {
    this.progressCache.delete(documentId);
  }

  /**
   * Update database with current progress
   */
  private async updateDatabaseProgress(
    documentId: string,
    progress: DocumentProgress,
    status?: 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED',
    error?: string,
  ): Promise<void> {
    try {
      const updateData: any = {
        processingProgress: progress.progressPercentage,
        processingStage: progress.currentStage,
        chunkProcessingMetadata: {
          totalChunks: progress.totalChunks,
          completedChunks: progress.completedChunks,
          failedChunks: progress.failedChunks,
          chunkDetails: progress.chunkDetails,
          lastUpdated: new Date().toISOString(),
        },
      };

      if (status) {
        updateData.processingStatus = status;
      }

      if (error) {
        updateData.processingError = error;
      }

      if (status === 'COMPLETED') {
        updateData.processedAt = new Date();
      }

      await this.prisma.document.update({
        where: { id: documentId },
        data: updateData,
      });
    } catch (error) {
      this.logger.error(
        `Failed to update database progress for document ${documentId}: ${error.message}`,
      );
      // Don't throw - we don't want to fail processing due to progress tracking issues
    }
  }

  /**
   * Get a summary of all chunks for logging
   */
  getProgressSummary(progress: DocumentProgress): string {
    const pending = progress.chunkDetails.filter(
      (c) => c.status === 'pending',
    ).length;
    const processing = progress.chunkDetails.filter(
      (c) => c.status === 'processing',
    ).length;

    return `Document ${progress.documentId}: ${progress.progressPercentage}% complete (${progress.completedChunks}/${progress.totalChunks} chunks done, ${processing} processing, ${pending} pending, ${progress.failedChunks} failed)`;
  }

  /**
   * Check if document processing is complete
   */
  isComplete(progress: DocumentProgress): boolean {
    return (
      progress.completedChunks + progress.failedChunks >= progress.totalChunks
    );
  }

  /**
   * Check if document processing has failed
   */
  hasFailed(progress: DocumentProgress): boolean {
    return progress.failedChunks > 0;
  }
}
