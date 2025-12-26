import { Injectable, Logger } from '@nestjs/common';
import Anthropic from '@anthropic-ai/sdk';
import { PdfChunker, ChunkInfo } from '../utils/pdf-chunker.util';
import { DocumentProgressService } from './document-progress.service';
import { DocumentProcessingGateway } from '../document-processing.gateway';

export interface ClaudeOCRResult {
  text: string;
  confidence: number;
  pageCount: number;
  method: 'claude-native-pdf' | 'claude-chunked-pdf';
}

export interface ChunkedOCRResult extends ClaudeOCRResult {
  totalChunks: number;
  processedChunks: number;
  failedChunks: number;
}

export interface RetryOptions {
  maxAttempts?: number;
  exponentialBackoff?: boolean;
}

@Injectable()
export class ClaudeOCRService {
  private readonly logger = new Logger(ClaudeOCRService.name);
  private readonly anthropic: Anthropic;
  private readonly isEnabled: boolean;
  private readonly timeout: number;
  private readonly maxRetries: number;
  private readonly parallelChunkLimit: number;
  private readonly chunkRetryAttempts: number;

  constructor(
    private readonly progressService?: DocumentProgressService,
    private readonly gateway?: DocumentProcessingGateway,
  ) {
    // Check if Claude OCR is enabled and API key is available
    this.isEnabled =
      process.env.ENABLE_CLAUDE_OCR?.toLowerCase() === 'true' &&
      !!process.env.ANTHROPIC_API_KEY;

    // Configure timeout (default: 60 seconds, configurable via env)
    this.timeout = parseInt(process.env.CLAUDE_OCR_TIMEOUT || '60000', 10);
    this.maxRetries = parseInt(process.env.CLAUDE_OCR_MAX_RETRIES || '3', 10);
    this.parallelChunkLimit = parseInt(
      process.env.PARALLEL_CHUNK_LIMIT || '3',
      10,
    );
    this.chunkRetryAttempts = parseInt(
      process.env.CHUNK_RETRY_ATTEMPTS || '3',
      10,
    );

    if (this.isEnabled) {
      this.anthropic = new Anthropic({
        apiKey: process.env.ANTHROPIC_API_KEY,
        timeout: this.timeout, // Add timeout configuration
        maxRetries: 0, // We'll handle retries ourselves for better control
      });
      this.logger.log(
        `Claude OCR service is enabled with native PDF support (timeout: ${this.timeout}ms, max retries: ${this.maxRetries})`,
      );
    } else {
      if (!process.env.ANTHROPIC_API_KEY) {
        this.logger.log(
          'Claude OCR is disabled. Set ANTHROPIC_API_KEY to enable',
        );
      } else {
        this.logger.log(
          'Claude OCR is disabled. Set ENABLE_CLAUDE_OCR=true to enable',
        );
      }
    }
  }

  /**
   * Check if Claude OCR is enabled
   */
  isOCREnabled(): boolean {
    return this.isEnabled;
  }

  /**
   * Extract text from PDF using Claude's native PDF processing
   * This uses Claude's built-in PDF understanding - no need for page-by-page conversion!
   */
  async extractTextFromPDF(
    buffer: Buffer,
    filename: string,
  ): Promise<ClaudeOCRResult> {
    try {
      this.logger.log(
        `Starting Claude native PDF extraction: ${filename} (${buffer.length} bytes)`,
      );

      if (!this.isEnabled) {
        throw new Error(
          'Claude OCR is disabled. Enable it by setting ENABLE_CLAUDE_OCR=true and ANTHROPIC_API_KEY',
        );
      }

      // Convert PDF buffer to base64
      const base64Pdf = buffer.toString('base64');

      this.logger.debug(`Sending PDF to Claude API for native processing`);

      // Wrap the API call with retry logic
      const response = await this.executeWithRetry(
        async () => {
          // Send entire PDF to Claude in a single API call
          return await this.anthropic.messages.create({
            model: 'claude-haiku-4-5', // Latest model with PDF support
            max_tokens: 16000, // Increased for long documents (up to ~16k tokens of extracted text)
            temperature: 0.1, // Low temperature for consistent, accurate extraction
            messages: [
              {
                role: 'user',
                content: [
                  {
                    type: 'document',
                    source: {
                      type: 'base64',
                      media_type: 'application/pdf',
                      data: base64Pdf,
                    },
                  },
                  {
                    type: 'text',
                    text: `You are an expert OCR system specializing in Kenyan legal documents. Extract ALL text from this PDF document with perfect accuracy, maintaining formatting, structure, and legal terminology.

IMPORTANT INSTRUCTIONS:
- Preserve document headers, titles, and case numbers
- Maintain party names and legal citations exactly as written
- Keep paragraph numbering and structure
- Preserve dates, signatures, and reference numbers
- Include any handwritten notes or annotations
- Maintain the exact formatting and layout
- For multi-page documents, clearly indicate page breaks with "--- Page N ---"

Return ONLY the extracted text, nothing else. Do not add any commentary, explanations, or meta-information. If the PDF is blank or unreadable, return an empty response.`,
                  },
                ],
              },
            ],
          });
        },
        filename,
        { exponentialBackoff: true },
      );

      // Extract text from Claude's response
      const extractedText =
        response.content
          .filter((block) => block.type === 'text')
          .map((block) => (block as any).text)
          .join('\n') || '';

      // Estimate page count from response metadata (if available) or text length
      // Claude processes the entire document, so we estimate based on text length
      const estimatedPageCount = Math.max(
        1,
        Math.ceil(extractedText.length / 3000),
      ); // ~3000 chars per page average

      // Calculate confidence based on response quality
      const confidence = this.calculateConfidence(
        extractedText,
        response.stop_reason || undefined,
      );

      this.logger.log(
        `Claude native PDF extraction completed: ${extractedText.length} characters extracted (estimated ${estimatedPageCount} pages, confidence: ${(confidence * 100).toFixed(1)}%)`,
      );

      return {
        text: extractedText,
        confidence,
        pageCount: estimatedPageCount,
        method: 'claude-native-pdf',
      };
    } catch (error) {
      this.logger.error(
        `Claude PDF extraction failed for ${filename}: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Extract text from PDF using chunked processing for large documents
   * This splits the PDF into manageable chunks and processes them in parallel
   */
  async extractTextFromPDFChunked(
    buffer: Buffer,
    filename: string,
    documentId?: string,
  ): Promise<ChunkedOCRResult> {
    try {
      this.logger.log(
        `Starting chunked Claude PDF extraction: ${filename} (${buffer.length} bytes)`,
      );

      if (!this.isEnabled) {
        throw new Error(
          'Claude OCR is disabled. Enable it by setting ENABLE_CLAUDE_OCR=true and ANTHROPIC_API_KEY',
        );
      }

      // Determine chunking strategy
      const strategy = await PdfChunker.determineStrategy(buffer);

      // If document is small enough, use standard processing
      if (!strategy.shouldChunk) {
        this.logger.log(
          `Document ${filename} is small (${strategy.totalPages} pages), using standard processing`,
        );
        const result = await this.extractTextFromPDF(buffer, filename);
        return {
          ...result,
          totalChunks: 1,
          processedChunks: 1,
          failedChunks: 0,
        };
      }

      // Split PDF into chunks
      const chunks = await PdfChunker.splitIntoChunks(buffer);
      this.logger.log(
        `Split ${filename} into ${chunks.length} chunks for parallel processing`,
      );

      // Initialize progress tracking
      if (documentId && this.progressService) {
        await this.progressService.initializeProgress(documentId, chunks);
      }

      // Emit chunk processing started event
      if (documentId && this.gateway) {
        this.gateway.emitChunkProcessingStarted({
          documentId,
          totalChunks: chunks.length,
          chunkSize: strategy.chunkSize,
          totalPages: strategy.totalPages,
        });
      }

      // Process chunks in parallel batches
      const chunkResults = await this.processChunksInParallel(
        chunks,
        filename,
        documentId,
      );

      // Check for failures
      const failedChunks = chunkResults.filter((r) => r.failed).length;
      if (failedChunks > 0) {
        const errorMsg = `${failedChunks} of ${chunks.length} chunks failed to process`;
        this.logger.error(`Chunked processing failed for ${filename}: ${errorMsg}`);

        if (documentId && this.progressService) {
          await this.progressService.markDocumentFailed(documentId, errorMsg);
        }

        if (documentId && this.gateway) {
          this.gateway.emitDocumentProcessingFailed({
            documentId,
            reason: errorMsg,
            failedChunks,
            totalChunks: chunks.length,
          });
        }

        throw new Error(errorMsg);
      }

      // Combine extracted text from all chunks
      const combinedText = chunkResults
        .sort((a, b) => a.chunkIndex - b.chunkIndex)
        .map((r) => r.text)
        .join('\n\n');

      // Calculate overall confidence
      const avgConfidence =
        chunkResults.reduce((sum, r) => sum + r.confidence, 0) /
        chunkResults.length;

      this.logger.log(
        `Chunked extraction completed for ${filename}: ${combinedText.length} characters from ${chunks.length} chunks`,
      );

      // Mark document as completed
      if (documentId && this.progressService) {
        await this.progressService.markDocumentCompleted(documentId);
      }

      return {
        text: combinedText,
        confidence: avgConfidence,
        pageCount: strategy.totalPages,
        method: 'claude-chunked-pdf',
        totalChunks: chunks.length,
        processedChunks: chunks.length - failedChunks,
        failedChunks,
      };
    } catch (error) {
      this.logger.error(
        `Chunked PDF extraction failed for ${filename}: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Process multiple chunks in parallel with controlled concurrency
   */
  private async processChunksInParallel(
    chunks: ChunkInfo[],
    filename: string,
    documentId?: string,
  ): Promise<Array<{ chunkIndex: number; text: string; confidence: number; failed: boolean }>> {
    const results: Array<{
      chunkIndex: number;
      text: string;
      confidence: number;
      failed: boolean;
    }> = [];

    // Process chunks in batches of parallelChunkLimit
    for (let i = 0; i < chunks.length; i += this.parallelChunkLimit) {
      const batch = chunks.slice(i, i + this.parallelChunkLimit);
      this.logger.debug(
        `Processing batch ${Math.floor(i / this.parallelChunkLimit) + 1}: chunks ${i} to ${i + batch.length - 1}`,
      );

      // Process batch in parallel
      const batchPromises = batch.map((chunk) =>
        this.processChunkWithRetry(chunk, filename, documentId),
      );

      const batchResults = await Promise.all(batchPromises);
      results.push(...batchResults);
    }

    return results;
  }

  /**
   * Process a single chunk with retry logic
   */
  private async processChunkWithRetry(
    chunk: ChunkInfo,
    filename: string,
    documentId?: string,
  ): Promise<{ chunkIndex: number; text: string; confidence: number; failed: boolean }> {
    let lastError: Error | undefined;

    for (let attempt = 1; attempt <= this.chunkRetryAttempts; attempt++) {
      try {
        this.logger.debug(
          `Processing chunk ${chunk.chunkIndex} (pages ${chunk.startPage}-${chunk.endPage}), attempt ${attempt}/${this.chunkRetryAttempts}`,
        );

        // Mark chunk as processing
        if (documentId && this.progressService) {
          await this.progressService.markChunkProcessing(
            documentId,
            chunk.chunkIndex,
          );
        }

        // Extract text from chunk
        const result = await this.extractTextFromPDFChunk(
          chunk.buffer,
          `${filename}_chunk_${chunk.chunkIndex}`,
          chunk.startPage,
          chunk.endPage,
        );

        // Mark chunk as completed
        if (documentId && this.progressService) {
          const progress = await this.progressService.markChunkCompleted(
            documentId,
            chunk.chunkIndex,
          );

          // Emit progress update
          if (this.gateway) {
            this.gateway.emitChunkProgress({
              documentId,
              chunkIndex: chunk.chunkIndex,
              startPage: chunk.startPage,
              endPage: chunk.endPage,
              totalChunks: progress.totalChunks,
              completedChunks: progress.completedChunks,
              progressPercentage: progress.progressPercentage,
              currentStage: progress.currentStage,
            });
          }
        }

        if (attempt > 1) {
          this.logger.log(
            `Chunk ${chunk.chunkIndex} succeeded on retry attempt ${attempt}`,
          );
        }

        return {
          chunkIndex: chunk.chunkIndex,
          text: result.text,
          confidence: result.confidence,
          failed: false,
        };
      } catch (error) {
        lastError = error as Error;
        this.logger.warn(
          `Chunk ${chunk.chunkIndex} attempt ${attempt}/${this.chunkRetryAttempts} failed: ${error.message}`,
        );

        // Mark chunk as failed
        if (documentId && this.progressService) {
          await this.progressService.markChunkFailed(
            documentId,
            chunk.chunkIndex,
            error.message,
            attempt,
          );
        }

        // Emit chunk failed event
        if (documentId && this.gateway) {
          this.gateway.emitChunkFailed({
            documentId,
            chunkIndex: chunk.chunkIndex,
            startPage: chunk.startPage,
            endPage: chunk.endPage,
            error: error.message,
            retryCount: attempt,
            maxRetries: this.chunkRetryAttempts,
            willRetry: attempt < this.chunkRetryAttempts,
          });
        }

        // Check if error is retryable
        if (!this.isTransientError(error as Error)) {
          this.logger.error(
            `Chunk ${chunk.chunkIndex} failed with non-retryable error: ${error.message}`,
          );
          break;
        }

        // Wait before retry
        if (attempt < this.chunkRetryAttempts) {
          const backoffDelay = this.calculateExponentialBackoff(attempt);
          this.logger.debug(
            `Waiting ${backoffDelay}ms before retry attempt ${attempt + 1} for chunk ${chunk.chunkIndex}`,
          );
          await this.delay(backoffDelay);
        }
      }
    }

    // All retries failed
    this.logger.error(
      `Chunk ${chunk.chunkIndex} failed after ${this.chunkRetryAttempts} attempts`,
    );

    return {
      chunkIndex: chunk.chunkIndex,
      text: '',
      confidence: 0,
      failed: true,
    };
  }

  /**
   * Extract text from a single PDF chunk
   */
  private async extractTextFromPDFChunk(
    buffer: Buffer,
    chunkName: string,
    startPage: number,
    endPage: number,
  ): Promise<ClaudeOCRResult> {
    const base64Pdf = buffer.toString('base64');

    const response = await this.anthropic.messages.create({
      model: 'claude-haiku-4-5',
      max_tokens: 16000,
      temperature: 0.1,
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'document',
              source: {
                type: 'base64',
                media_type: 'application/pdf',
                data: base64Pdf,
              },
            },
            {
              type: 'text',
              text: `You are an expert OCR system specializing in Kenyan legal documents. Extract ALL text from pages ${startPage} to ${endPage} of this PDF document with perfect accuracy, maintaining formatting, structure, and legal terminology.

IMPORTANT INSTRUCTIONS:
- Preserve document headers, titles, and case numbers
- Maintain party names and legal citations exactly as written
- Keep paragraph numbering and structure
- Preserve dates, signatures, and reference numbers
- Include any handwritten notes or annotations
- Maintain the exact formatting and layout
- For multi-page chunks, clearly indicate page breaks with "--- Page N ---"

Return ONLY the extracted text, nothing else. Do not add any commentary, explanations, or meta-information.`,
            },
          ],
        },
      ],
    });

    const extractedText =
      response.content
        .filter((block) => block.type === 'text')
        .map((block) => (block as any).text)
        .join('\n') || '';

    const pageCount = endPage - startPage + 1;
    const confidence = this.calculateConfidence(
      extractedText,
      response.stop_reason || undefined,
    );

    this.logger.debug(
      `Extracted ${extractedText.length} characters from chunk ${chunkName} (${pageCount} pages)`,
    );

    return {
      text: extractedText,
      confidence,
      pageCount,
      method: 'claude-native-pdf',
    };
  }

  /**
   * Extract text from a single image buffer (for standalone image files)
   */
  async extractTextFromImageBuffer(
    buffer: Buffer,
    filename: string,
  ): Promise<string> {
    try {
      this.logger.log(
        `Extracting text from image file using Claude: ${filename}`,
      );

      if (!this.isEnabled) {
        throw new Error(
          'Claude OCR is disabled. Enable it by setting ENABLE_CLAUDE_OCR=true and ANTHROPIC_API_KEY',
        );
      }

      // Detect image type from buffer
      const mimeType = this.detectImageMimeType(buffer, filename);

      // Convert buffer to base64
      const base64Image = buffer.toString('base64');

      // Wrap the API call with retry logic
      const response = await this.executeWithRetry(
        async () => {
          // Extract text using Claude Vision
          return await this.anthropic.messages.create({
            model: 'claude-haiku-4-5',
            max_tokens: 4096,
            temperature: 0.1,
            messages: [
              {
                role: 'user',
                content: [
                  {
                    type: 'image',
                    source: {
                      type: 'base64',
                      media_type: mimeType,
                      data: base64Image,
                    },
                  },
                  {
                    type: 'text',
                    text: `You are an expert OCR system specializing in Kenyan legal documents. Extract ALL text from this image with perfect accuracy, maintaining formatting, structure, and legal terminology. Preserve:
- Document headers and titles
- Party names and case numbers
- Paragraphs and numbering
- Legal citations and references
- Dates and signatures
- Any handwritten notes or annotations

Return ONLY the extracted text, nothing else. If the image is blank or unreadable, return an empty response.`,
                  },
                ],
              },
            ],
          });
        },
        filename,
        { exponentialBackoff: true },
      );

      const extractedText =
        response.content
          .filter((block) => block.type === 'text')
          .map((block) => (block as any).text)
          .join('\n') || '';

      this.logger.log(
        `Extracted ${extractedText.length} characters from image: ${filename}`,
      );

      return extractedText;
    } catch (error) {
      this.logger.error(
        `Failed to extract text from image ${filename}: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Calculate confidence score based on extracted text quality and API response
   */
  private calculateConfidence(text: string, stopReason?: string): number {
    if (!text || text.trim().length === 0) {
      return 0;
    }

    let confidence = 0.7; // Base confidence for Claude

    // Text length indicator
    const textLength = text.length;
    if (textLength > 5000) confidence += 0.15;
    else if (textLength > 1000) confidence += 0.1;
    else if (textLength > 500) confidence += 0.05;

    // Check if API completed successfully
    if (stopReason === 'end_turn') {
      confidence += 0.1;
    } else if (stopReason === 'max_tokens') {
      // Document might be truncated
      confidence -= 0.1;
      this.logger.warn(
        'Claude response reached max_tokens - document may be truncated',
      );
    }

    // Check for reasonable word count
    const wordCount = text
      .split(/\s+/)
      .filter((word) => word.length > 0).length;
    if (wordCount > 100) confidence += 0.05;

    // Ensure confidence is between 0 and 1
    return Math.min(Math.max(confidence, 0), 1);
  }

  /**
   * Detect image MIME type from buffer and filename
   */
  private detectImageMimeType(
    buffer: Buffer,
    filename: string,
  ): 'image/jpeg' | 'image/png' | 'image/gif' | 'image/webp' {
    // Check magic numbers
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
      return 'image/jpeg';
    }
    if (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    ) {
      return 'image/png';
    }
    if (buffer[0] === 0x47 && buffer[1] === 0x49 && buffer[2] === 0x46) {
      return 'image/gif';
    }
    if (
      buffer[8] === 0x57 &&
      buffer[9] === 0x45 &&
      buffer[10] === 0x42 &&
      buffer[11] === 0x50
    ) {
      return 'image/webp';
    }

    // Fallback to extension
    const ext = filename.toLowerCase().split('.').pop();
    if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
    if (ext === 'png') return 'image/png';
    if (ext === 'gif') return 'image/gif';
    if (ext === 'webp') return 'image/webp';

    // Default to JPEG
    return 'image/jpeg';
  }

  /**
   * Execute Claude API call with retry logic and exponential backoff
   */
  private async executeWithRetry<T>(
    operation: () => Promise<T>,
    filename: string,
    options: RetryOptions = {},
  ): Promise<T> {
    const maxAttempts = options.maxAttempts || this.maxRetries;
    const exponentialBackoff =
      options.exponentialBackoff !== undefined
        ? options.exponentialBackoff
        : true;

    let lastError: Error | undefined;

    this.logger.log(
      `Starting Claude OCR extraction for ${filename} (max ${maxAttempts} attempts)`,
    );

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        this.logger.debug(
          `Claude OCR attempt ${attempt}/${maxAttempts} for ${filename}`,
        );

        // Execute the operation
        const result = await operation();

        if (attempt > 1) {
          this.logger.log(
            `Claude OCR succeeded on retry attempt ${attempt} for ${filename}`,
          );
        }

        return result;
      } catch (error) {
        lastError = error as Error;

        this.logger.warn(
          `Claude OCR attempt ${attempt}/${maxAttempts} failed for ${filename}: ${error.message}`,
        );

        // Check if error is retryable
        if (!this.isTransientError(error as Error)) {
          this.logger.error(
            `Claude OCR failed with non-retryable error for ${filename}: ${error.message}`,
            error.stack,
          );
          throw error;
        }

        // If this is not the last attempt, wait before retrying
        if (attempt < maxAttempts) {
          const backoffDelay = exponentialBackoff
            ? this.calculateExponentialBackoff(attempt)
            : 1000; // Fixed 1s delay if not exponential

          this.logger.debug(
            `Waiting ${backoffDelay}ms before retry attempt ${attempt + 1} for ${filename}`,
          );

          await this.delay(backoffDelay);
        }
      }
    }

    // All attempts failed
    this.logger.error(
      `Claude OCR failed after ${maxAttempts} attempts for ${filename}`,
      lastError?.stack,
    );

    throw lastError || new Error('Claude OCR failed after all retries');
  }

  /**
   * Calculate exponential backoff delay
   * Returns: 1s, 2s, 4s, 8s, 16s (capped at 16s)
   */
  private calculateExponentialBackoff(attempt: number): number {
    const baseDelay = 1000; // 1 second
    const maxDelay = 16000; // Cap at 16 seconds
    const delay = baseDelay * Math.pow(2, attempt - 1);
    return Math.min(delay, maxDelay);
  }

  /**
   * Check if an error is transient (retryable)
   */
  private isTransientError(error: Error): boolean {
    const errorMessage = error.message.toLowerCase();

    // Timeout errors - definitely retry
    if (
      errorMessage.includes('timeout') ||
      errorMessage.includes('timed out') ||
      errorMessage.includes('request timed out')
    ) {
      return true;
    }

    // Network errors
    if (
      errorMessage.includes('network') ||
      errorMessage.includes('econnrefused') ||
      errorMessage.includes('econnreset') ||
      errorMessage.includes('etimedout') ||
      errorMessage.includes('socket hang up')
    ) {
      return true;
    }

    // Rate limiting from Anthropic
    if (
      errorMessage.includes('rate limit') ||
      errorMessage.includes('429') ||
      errorMessage.includes('too many requests')
    ) {
      return true;
    }

    // Temporary server errors
    if (
      errorMessage.includes('503') ||
      errorMessage.includes('service unavailable') ||
      errorMessage.includes('502') ||
      errorMessage.includes('bad gateway') ||
      errorMessage.includes('500') ||
      errorMessage.includes('internal server error')
    ) {
      return true;
    }

    // Claude/Anthropic specific transient errors
    if (
      errorMessage.includes('overloaded') ||
      errorMessage.includes('capacity') ||
      errorMessage.includes('temporarily unavailable')
    ) {
      return true;
    }

    // Non-retryable errors (permanent failures)
    if (
      errorMessage.includes('400') || // Bad request
      errorMessage.includes('401') || // Unauthorized
      errorMessage.includes('403') || // Forbidden
      errorMessage.includes('404') || // Not found
      errorMessage.includes('invalid api key') ||
      errorMessage.includes('authentication failed') ||
      errorMessage.includes('malformed') ||
      errorMessage.includes('unauthorized')
    ) {
      return false;
    }

    // Default: treat as transient (better to retry than give up)
    return true;
  }

  /**
   * Delay execution for specified milliseconds
   */
  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
