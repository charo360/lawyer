import { Injectable, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bull';
import { Queue } from 'bull';
import { PrismaService } from '../../database/prisma.service';
import { DocumentProcessingJobData } from '../../queue/services/document-processing.service';

export interface ProcessingEstimate {
  estimatedDurationSeconds: number;
  estimatedCompletionAt: Date;
  queuePosition: number;
  factors: {
    baseProcessingTime: number;
    ocrTime: number;
    queueWaitTime: number;
    needsOCR: boolean;
    estimatedPages: number;
  };
}

@Injectable()
export class DocumentProcessingEstimator {
  private readonly logger = new Logger(DocumentProcessingEstimator.name);

  // Base processing times (seconds)
  private readonly BASE_TIME_PER_MB = 3; // 3 seconds per MB
  private readonly MIN_PROCESSING_TIME = 5; // Minimum 5 seconds
  private readonly MAX_PROCESSING_TIME = 300; // Maximum 5 minutes

  // OCR times (seconds per page)
  private readonly CLAUDE_OCR_TIME_PER_PAGE = 15; // ~15s per page
  private readonly OPENAI_OCR_TIME_PER_PAGE = 25; // ~25s per page (fallback)
  private readonly NATIVE_EXTRACTION_TIME = 2; // 2s for native text extraction

  // Queue processing
  private readonly AVG_JOB_DURATION_FALLBACK = 30; // 30 seconds default

  constructor(
    @InjectQueue('document-processing')
    private documentQueue: Queue<DocumentProcessingJobData>,
    private readonly prismaService: PrismaService,
  ) {}

  /**
   * Estimate processing time for a document
   */
  async estimateProcessingTime(
    fileSizeBytes: number,
    mimeType: string,
    originalName: string,
  ): Promise<ProcessingEstimate> {
    try {
      const fileSizeMB = fileSizeBytes / (1024 * 1024);

      // Determine if OCR is likely needed
      const needsOCR = this.likelyNeedsOCR(mimeType, originalName);

      // Estimate page count from file size
      const estimatedPages = this.estimatePageCount(fileSizeMB, mimeType);

      // Calculate base processing time
      const baseTime = Math.max(
        this.MIN_PROCESSING_TIME,
        fileSizeMB * this.BASE_TIME_PER_MB,
      );

      // Calculate OCR time if needed
      let ocrTime = 0;
      if (needsOCR) {
        // Use Claude OCR time (primary), with OpenAI as fallback consideration
        ocrTime = estimatedPages * this.CLAUDE_OCR_TIME_PER_PAGE;

        // Add safety margin for potential fallback to OpenAI
        ocrTime += estimatedPages * 2; // +2s per page safety margin
      } else {
        ocrTime = this.NATIVE_EXTRACTION_TIME;
      }

      // Get queue statistics
      const queueStats = await this.getQueueStatistics();
      const queuePosition = queueStats.waiting;

      // Calculate queue wait time
      const avgJobDuration = await this.getAverageJobDuration();
      const queueWaitTime = queuePosition * avgJobDuration;

      // Total estimated time
      let totalEstimate = baseTime + ocrTime + queueWaitTime;

      // Add overhead for OpenAI upload, vector store, AI analysis (~10-20s)
      totalEstimate += 15;

      // Cap at maximum
      totalEstimate = Math.min(totalEstimate, this.MAX_PROCESSING_TIME);

      // Calculate estimated completion time
      const estimatedCompletionAt = new Date(Date.now() + totalEstimate * 1000);

      this.logger.log(`Processing estimate calculated`, {
        fileSizeMB: fileSizeMB.toFixed(2),
        mimeType,
        needsOCR,
        estimatedPages,
        baseTime,
        ocrTime,
        queueWaitTime,
        queuePosition,
        totalEstimate,
      });

      return {
        estimatedDurationSeconds: Math.round(totalEstimate),
        estimatedCompletionAt,
        queuePosition,
        factors: {
          baseProcessingTime: Math.round(baseTime),
          ocrTime: Math.round(ocrTime),
          queueWaitTime: Math.round(queueWaitTime),
          needsOCR,
          estimatedPages,
        },
      };
    } catch (error) {
      this.logger.error(
        `Failed to estimate processing time: ${error.message}`,
        error.stack,
      );

      // Return conservative fallback estimate
      return {
        estimatedDurationSeconds: 60, // 1 minute fallback
        estimatedCompletionAt: new Date(Date.now() + 60000),
        queuePosition: 0,
        factors: {
          baseProcessingTime: 30,
          ocrTime: 20,
          queueWaitTime: 10,
          needsOCR: true,
          estimatedPages: 5,
        },
      };
    }
  }

  /**
   * Determine if document likely needs OCR
   */
  private likelyNeedsOCR(mimeType: string, filename: string): boolean {
    // Images always need OCR
    if (mimeType.startsWith('image/')) {
      return true;
    }

    // Image file extensions
    const imageExtensions = ['.jpg', '.jpeg', '.png', '.gif', '.bmp', '.tiff'];
    const lowerFilename = filename.toLowerCase();
    if (imageExtensions.some((ext) => lowerFilename.endsWith(ext))) {
      return true;
    }

    // PDFs might need OCR (we can't tell until we try extraction)
    // Assume 30% of PDFs need OCR (scanned documents)
    if (mimeType === 'application/pdf') {
      // Return true to be conservative - better to overestimate than underestimate
      // Real OCR determination happens during processing
      return true;
    }

    // Text-based documents don't need OCR
    return false;
  }

  /**
   * Estimate page count from file size and mime type
   */
  private estimatePageCount(fileSizeMB: number, mimeType: string): number {
    // Typical page sizes:
    // - PDF with text: ~50-200 KB per page
    // - PDF with images: ~200-500 KB per page
    // - Images: ~1-3 MB per page

    if (mimeType.startsWith('image/')) {
      // Images are typically single page
      return 1;
    }

    if (mimeType === 'application/pdf') {
      // Average ~150 KB per page for PDFs
      const avgKBPerPage = 150;
      const fileSizeKB = fileSizeMB * 1024;
      return Math.max(1, Math.ceil(fileSizeKB / avgKBPerPage));
    }

    // For other documents (DOCX, DOC, TXT), estimate based on typical sizes
    const avgKBPerPage = 50;
    const fileSizeKB = fileSizeMB * 1024;
    return Math.max(1, Math.ceil(fileSizeKB / avgKBPerPage));
  }

  /**
   * Get queue statistics
   */
  private async getQueueStatistics(): Promise<{
    waiting: number;
    active: number;
    completed: number;
    failed: number;
  }> {
    try {
      const [waiting, active, completed, failed] = await Promise.all([
        this.documentQueue.getWaiting(),
        this.documentQueue.getActive(),
        this.documentQueue.getCompleted(),
        this.documentQueue.getFailed(),
      ]);

      return {
        waiting: waiting.length,
        active: active.length,
        completed: completed.length,
        failed: failed.length,
      };
    } catch (error) {
      this.logger.warn(`Failed to get queue statistics: ${error.message}`);
      return { waiting: 0, active: 0, completed: 0, failed: 0 };
    }
  }

  /**
   * Get average job duration from historical data
   */
  private async getAverageJobDuration(): Promise<number> {
    try {
      // Query last 50 completed documents to calculate average processing time
      const recentDocuments = await this.prismaService.document.findMany({
        where: {
          actualDurationSec: { not: null },
          processedAt: {
            gte: new Date(Date.now() - 24 * 60 * 60 * 1000), // Last 24 hours
          },
        },
        select: {
          actualDurationSec: true,
        },
        orderBy: { processedAt: 'desc' },
        take: 50,
      });

      if (recentDocuments.length === 0) {
        return this.AVG_JOB_DURATION_FALLBACK;
      }

      const totalDuration = recentDocuments.reduce(
        (sum, doc) => sum + (doc.actualDurationSec || 0),
        0,
      );

      const avgDuration = totalDuration / recentDocuments.length;

      this.logger.debug(
        `Calculated average job duration: ${avgDuration}s from ${recentDocuments.length} recent jobs`,
      );

      return avgDuration;
    } catch (error) {
      this.logger.warn(
        `Failed to calculate average job duration: ${error.message}`,
      );
      return this.AVG_JOB_DURATION_FALLBACK;
    }
  }

  /**
   * Update actual processing time for completed document
   * This helps improve future estimates
   */
  async recordActualProcessingTime(
    documentId: string,
    startTime: Date,
    endTime: Date,
  ): Promise<void> {
    try {
      const durationMs = endTime.getTime() - startTime.getTime();
      const durationSec = Math.round(durationMs / 1000);

      await this.prismaService.document.update({
        where: { id: documentId },
        data: { actualDurationSec: durationSec },
      });

      this.logger.debug(
        `Recorded actual processing time for ${documentId}: ${durationSec}s`,
      );
    } catch (error) {
      this.logger.warn(
        `Failed to record actual processing time: ${error.message}`,
      );
    }
  }
}
