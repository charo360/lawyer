import {
  Processor,
  Process,
  OnQueueActive,
  OnQueueCompleted,
  OnQueueFailed,
} from '@nestjs/bull';
import { Logger } from '@nestjs/common';
import { Job } from 'bull';
import { PrismaService } from '../../database/prisma.service';
import {
  DocumentProcessingJobData,
  ProcessingResult,
} from '../services/document-processing.service';
import { ProcessingStatus } from '@prisma/client';
import { FileStorageService } from '../../documents/services/file-storage.service';
import { CaseAnalyzerService } from '../../ai/services/case-analyzer.service';
import { TextExtractionService } from '../../documents/services/text-extraction.service';
import { DocumentTypeDetectionService } from '../../documents/services/document-type-detection.service';
import { OpenAIFileService } from '../../documents/services/openai-file.service';
import { VectorStoreService } from '../../case-chat/services/vector-store.service';
import { UploadRetryService } from '../../documents/services/upload-retry.service';
import {
  OpenAIUploadStatus,
  VectorStoreUploadStatus,
  UploadHealthStatus,
  UploadStatusHelper,
} from '../../documents/enums/upload-status.enum';
import { DocumentProcessingGateway } from '../../documents/document-processing.gateway';
import { OpenAI } from 'openai';
// Note: EmbeddingMigrationService removed - using OpenAI Assistants API
import * as pdfParse from 'pdf-parse';
import * as mammoth from 'mammoth';
import * as WordExtractor from 'word-extractor';

@Processor('document-processing')
export class DocumentProcessor {
  private readonly logger = new Logger(DocumentProcessor.name);
  private readonly openai: OpenAI;

  constructor(
    private readonly prismaService: PrismaService,
    private readonly fileStorageService: FileStorageService,
    private readonly caseAnalyzerService: CaseAnalyzerService,
    private readonly textExtractionService: TextExtractionService,
    private readonly documentTypeDetectionService: DocumentTypeDetectionService,
    private readonly openaiFileService: OpenAIFileService,
    private readonly vectorStoreService: VectorStoreService,
    private readonly uploadRetryService: UploadRetryService,
    private readonly documentProcessingGateway: DocumentProcessingGateway,
    // Note: embeddingMigrationService removed - using OpenAI Assistants API
  ) {
    this.openai = new OpenAI({
      apiKey: process.env.OPENAI_API_KEY,
    });
  }

  @Process('process-document')
  async processDocument(
    job: Job<DocumentProcessingJobData>,
  ): Promise<ProcessingResult> {
    const { documentId, mimeType, fileUrl, originalName, filename } = job.data;

    this.logger.log(`Processing document: ${documentId} - ${originalName}`);

    try {
      // Get document metadata for WebSocket emission
      const docMetadata = await this.prismaService.document.findUnique({
        where: { id: documentId },
        select: { size: true },
      });

      // Emit extraction started event
      this.documentProcessingGateway.emitExtractionStarted({
        documentId,
        filename: originalName || filename,
        mimeType,
        fileSize: docMetadata?.size || 0,
      });

      // Update document status to processing
      await this.updateDocumentStatus(documentId, ProcessingStatus.PROCESSING);

      let result: ProcessingResult = {
        documentId,
      };

      // Process based on MIME type
      if (mimeType === 'application/pdf') {
        result = await this.processPDF(job.data, job);
      } else if (this.isTextDocument(mimeType)) {
        result = await this.processTextDocument(job.data, job);
      } else {
        // For other document types, just mark as completed without extraction
        result = {
          documentId,
          extractedText: undefined,
          textConfidence: undefined,
          pageCount: undefined,
          language: 'unknown',
        };
      }

      // Update database with processing results
      await this.updateDocumentWithResults(documentId, result);

      // Emit progress after extraction
      this.documentProcessingGateway.emitExtractionProgress({
        documentId,
        progress: 70,
        message: 'Text extraction completed',
      });

      // Perform AI analysis if text was extracted
      if (result.extractedText && result.extractedText.trim().length > 100) {
        try {
          this.logger.log(`Starting AI analysis for document: ${documentId}`);

          // Emit analysis started event
          this.documentProcessingGateway.emitAnalysisStarted(documentId);

          await this.caseAnalyzerService.analyzeDocument(
            documentId,
            result.extractedText,
            originalName,
          );
          job.progress(90);

          // Emit analysis completed (summary will be updated by the analyzer service)
          this.documentProcessingGateway.emitAnalysisCompleted(documentId, {
            summary: result.summary,
            keyPoints: result.keyPoints,
          });

          // AUTO-UPDATE CASE: If document is already linked to a case, update it with extraction data
          try {
            const documentWithCase =
              await this.prismaService.document.findUnique({
                where: { id: documentId },
                select: {
                  caseId: true,
                  caseExtractions: {
                    orderBy: { extractedAt: 'desc' },
                    take: 1,
                    select: { id: true, extractionStatus: true },
                  },
                },
              });

            if (
              documentWithCase?.caseId &&
              documentWithCase.caseExtractions.length > 0
            ) {
              const latestExtraction = documentWithCase.caseExtractions[0];
              if (latestExtraction.extractionStatus === 'COMPLETED') {
                this.logger.log(
                  `Auto-updating case ${documentWithCase.caseId} with extraction from document ${documentId}`,
                );
                await this.caseAnalyzerService.updateCaseWithNewExtraction(
                  documentWithCase.caseId,
                  latestExtraction.id,
                );
                this.logger.log(
                  `Successfully auto-updated case ${documentWithCase.caseId}`,
                );

                // Emit real-time update to all clients viewing this case
                this.documentProcessingGateway.emitCaseUpdated(
                  documentWithCase.caseId,
                  {
                    documentId,
                    extractionId: latestExtraction.id,
                    message: 'Case updated with new extraction data',
                  },
                );
              }
            }
          } catch (caseUpdateError) {
            this.logger.warn(
              `Failed to auto-update case with extraction from document ${documentId}: ${caseUpdateError.message}`,
            );
            // Don't fail the entire job - just log the warning
          }
        } catch (aiError) {
          this.logger.warn(
            `AI analysis failed for document ${documentId}: ${aiError.message}`,
          );
          // Continue with processing even if AI analysis fails
        }

        // Note: Vector embeddings now handled by OpenAI Assistants API
        // Documents will be automatically indexed when uploaded to case vector stores
        this.logger.log(
          `Document processing completed for ${documentId}. Vector indexing will occur during Assistant integration.`,
        );

        job.progress(95);
      }

      // For all documents with extracted text and OpenAI file ID, add to vector store
      const { caseId: jobCaseId } = job.data;

      // Get document to check for OpenAI file ID and case assignment
      const doc = await this.prismaService.document.findUnique({
        where: { id: documentId },
        select: {
          openaiTextFileId: true,
          openaiFileId: true,
          openaiUploadStatus: true,
          caseId: true,
        },
      });

      const fileIdForVectorStore = doc?.openaiTextFileId || doc?.openaiFileId;
      const hasCaseId = doc?.caseId || jobCaseId;

      if (fileIdForVectorStore) {
        if (hasCaseId) {
          // Has case - add to vector store immediately
          try {
            this.logger.log(
              `Adding document to case vector store: ${documentId} (using ${doc?.openaiTextFileId ? 'text file' : 'original file'})`,
            );

            await this.addDocumentToCaseVectorStoreWithRetry(
              documentId,
              hasCaseId,
              fileIdForVectorStore,
            );

            job.progress(98);
          } catch (vectorError) {
            this.logger.warn(
              `Failed to add document to vector store: ${vectorError.message}`,
            );
            // Don't fail the entire job - background recovery will retry
          }
        } else {
          // No case yet - mark as pending for later
          this.logger.log(
            `Document ${documentId} has no case - vector store upload deferred`,
          );

          await this.prismaService.document.update({
            where: { id: documentId },
            data: {
              vectorStoreStatus: VectorStoreUploadStatus.PENDING,
              uploadHealthStatus:
                doc?.openaiUploadStatus === OpenAIUploadStatus.COMPLETED
                  ? UploadHealthStatus.DEGRADED
                  : UploadHealthStatus.HEALTHY,
            },
          });
        }
      } else {
        this.logger.debug(
          `Document ${documentId} has no OpenAI file ID - skipping vector store`,
        );
      }

      // Update case extraction counter if this document belongs to a case
      if (job.data.caseId) {
        try {
          const currentCase = await this.prismaService.case.findUnique({
            where: { id: job.data.caseId },
            select: {
              extractionsCompleted: true,
              extractionsTotal: true,
              extractionStatus: true,
            },
          });

          if (currentCase) {
            const newExtractionsCompleted =
              currentCase.extractionsCompleted + 1;
            const updateData: any = {
              extractionsCompleted: newExtractionsCompleted,
            };

            // If all extractions are complete, update status
            if (
              newExtractionsCompleted >= currentCase.extractionsTotal &&
              currentCase.extractionsTotal > 0
            ) {
              updateData.extractionStatus = 'COMPLETED';
              this.logger.log(
                `All extractions completed for case: ${job.data.caseId}`,
              );
            } else if (currentCase.extractionStatus === 'PENDING') {
              updateData.extractionStatus = 'IN_PROGRESS';
            }

            await this.prismaService.case.update({
              where: { id: job.data.caseId },
              data: updateData,
            });

            this.logger.log(
              `Updated case extraction counter: ${newExtractionsCompleted}/${currentCase.extractionsTotal}`,
            );
          }
        } catch (error) {
          // Log error but don't fail the document processing
          this.logger.error(
            `Failed to update case extraction counter for case ${job.data.caseId}`,
            error.stack,
          );
        }
      }

      this.logger.log(`Document processed successfully: ${documentId}`);

      // Emit extraction completed event - with error handling
      if (!this.documentProcessingGateway) {
        this.logger.error('DocumentProcessingGateway is not initialized!');
      } else {
        try {
          this.documentProcessingGateway.emitExtractionCompleted({
            documentId,
            extractedText: result.extractedText || '',
            pageCount: result.pageCount,
            wordCount: result.extractedText
              ? result.extractedText.split(/\s+/).filter((w) => w.length > 0)
                  .length
              : 0,
            language: result.language,
            confidence: result.textConfidence,
            extractionMethod: result.extractionMethod,
            summary: result.summary,
            keyPoints: result.keyPoints,
          });
        } catch (wsError) {
          this.logger.warn(
            `WebSocket emission failed for document ${documentId}: ${wsError.message}`,
            wsError.stack,
          );
          // Continue execution - don't fail the job due to WebSocket issues
        }
      }

      // Update status to completed - AFTER WebSocket emission
      await this.updateDocumentStatus(documentId, ProcessingStatus.COMPLETED);

      return result;
    } catch (error) {
      this.logger.error(
        `Document processing failed: ${documentId}`,
        error.stack,
      );

      // Emit extraction failed event
      this.documentProcessingGateway.emitExtractionFailed({
        documentId,
        error: error.message,
        stage: 'processing',
      });

      // Update document status to failed
      await this.updateDocumentStatus(
        documentId,
        ProcessingStatus.FAILED,
        error.message,
      );

      throw error;
    }
  }

  @Process('extract-text')
  async extractText(
    job: Job<DocumentProcessingJobData>,
  ): Promise<ProcessingResult> {
    const { documentId, mimeType, fileUrl, originalName } = job.data;

    this.logger.log(`Extracting text from: ${documentId} - ${originalName}`);

    try {
      await this.updateDocumentStatus(documentId, ProcessingStatus.PROCESSING);

      let result: ProcessingResult = {
        documentId,
      };

      if (mimeType === 'application/pdf') {
        result = await this.extractTextFromPDF(job.data, job);
      } else {
        result = {
          documentId,
          extractedText: undefined,
          textConfidence: 0,
          error: 'Text extraction not supported for this file type',
        };
      }

      // Update database with extraction results
      await this.updateDocumentWithTextResults(documentId, result);

      // Update status to completed
      await this.updateDocumentStatus(documentId, ProcessingStatus.COMPLETED);

      return result;
    } catch (error) {
      this.logger.error(`Text extraction failed: ${documentId}`, error.stack);

      await this.updateDocumentStatus(
        documentId,
        ProcessingStatus.FAILED,
        error.message,
      );

      throw error;
    }
  }

  /**
   * Process PDF documents
   */
  private async processPDF(
    data: DocumentProcessingJobData,
    job: Job,
  ): Promise<ProcessingResult> {
    const { documentId, filename } = data;

    job.progress(10);

    try {
      // Check if we have cached text to avoid unnecessary download
      const cachedDocument = await this.prismaService.document.findUnique({
        where: { id: documentId },
        select: {
          extractedText: true,
          extractionMethod: true,
        },
      });

      let buffer: Buffer | undefined;

      // Only download PDF if we don't have sufficient cached text
      if (
        !cachedDocument?.extractedText ||
        cachedDocument.extractedText.length < 100
      ) {
        this.logger.log(`Downloading PDF file: ${filename}`);
        buffer = await this.downloadFileWithRetry(filename, 3);
        job.progress(30);
      } else {
        this.logger.log(
          `Skipping PDF download - using cached extracted text (${cachedDocument.extractedText.length} chars, method: ${cachedDocument.extractionMethod})`,
        );
        job.progress(30);
      }

      // Extract text from PDF (will use cached text if available)
      const extractionResult = await this.extractTextFromPDF(data, job, buffer);

      job.progress(80);

      // Basic analysis
      const result: ProcessingResult = {
        ...extractionResult,
        language: this.detectLanguage(extractionResult.extractedText || ''),
        summary: await this.generateBasicSummary(
          extractionResult.extractedText || '',
        ),
      };

      job.progress(100);

      return result;
    } catch (error) {
      this.logger.error(`PDF processing failed: ${documentId}`, error.stack);
      throw error;
    }
  }

  /**
   * Extract text from PDF using pdf-parse with OCR fallback
   */
  private async extractTextFromPDF(
    data: DocumentProcessingJobData,
    job: Job,
    buffer?: Buffer,
  ): Promise<ProcessingResult> {
    const { documentId, filename, originalName } = data;

    try {
      // First, check if text already exists in database (from upload phase)
      const existingDocument = await this.prismaService.document.findUnique({
        where: { id: documentId },
        select: {
          extractedText: true,
          extractionMethod: true,
          isScannedDocument: true,
          ocrConfidence: true,
          pageCount: true,
          ocrAttempted: true,
          textConfidence: true,
        },
      });

      let extractedText: string;
      let pageCount: number;
      let textConfidence: number;
      let extractionMethod: 'native' | 'ocr' | 'claude-ocr' | 'hybrid';
      let isScannedDocument: boolean;
      let ocrAttempted: boolean;

      // If text exists and is sufficient, reuse it (avoid duplicate Claude API calls)
      if (
        existingDocument?.extractedText &&
        existingDocument.extractedText.length >= 100
      ) {
        this.logger.log(
          `Reusing previously extracted text from upload phase: ${existingDocument.extractedText.length} characters (method: ${existingDocument.extractionMethod})`,
        );

        extractedText = existingDocument.extractedText;
        pageCount = existingDocument.pageCount || 0;
        textConfidence =
          existingDocument.textConfidence ||
          existingDocument.ocrConfidence ||
          0.8;
        extractionMethod =
          (existingDocument.extractionMethod as
            | 'native'
            | 'ocr'
            | 'claude-ocr'
            | 'hybrid') || 'native';
        isScannedDocument = existingDocument.isScannedDocument || false;
        ocrAttempted = existingDocument.ocrAttempted || false;

        job.progress(60);

        this.logger.log(`Using cached extraction: ${filename}`, {
          textLength: extractedText.length,
          pageCount,
          confidence: textConfidence,
          extractionMethod,
          isScanned: isScannedDocument,
          ocrAttempted,
          source: 'database-cache',
        });
      } else {
        // No cached text found or insufficient - extract text
        this.logger.log(
          `No cached text found or insufficient (${existingDocument?.extractedText?.length || 0} chars). Extracting text with OCR fallback: ${originalName}`,
        );

        // Download file if buffer not provided
        if (!buffer) {
          this.logger.log(
            `Downloading PDF file for text extraction: ${filename}`,
          );
          buffer = await this.downloadFileWithRetry(filename, 3);
          job.progress(20);
        }

        // Use TextExtractionService with OCR fallback and metadata
        const extractionResult =
          await this.textExtractionService.extractTextWithMetadata(
            {
              buffer,
              filename: originalName || filename,
              mimeType: 'application/pdf',
            },
            documentId, // Pass documentId for progress tracking
          );

        job.progress(60);

        extractedText = extractionResult.text;
        pageCount = extractionResult.pageCount || 0;
        textConfidence =
          extractionResult.ocrConfidence ||
          this.calculateTextConfidence(extractedText);
        extractionMethod = extractionResult.extractionMethod;
        isScannedDocument = extractionResult.isScannedDocument;
        ocrAttempted = extractionResult.ocrAttempted;

        this.logger.log(`PDF extraction completed: ${filename}`, {
          textLength: extractedText.length,
          pageCount,
          confidence: textConfidence,
          extractionMethod,
          isScanned: isScannedDocument,
          ocrAttempted,
          source: 'fresh-extraction',
        });
      }

      // Note: Document type detection removed - AI analysis (CaseAnalyzerService.analyzeDocument)
      // already performs classification, so this was redundant and causing duplicate OpenAI calls.
      // The AI analysis runs after this method in processDocument() and provides more comprehensive
      // classification including confidence scores, case details, and entity extraction.

      // Upload extracted text to OpenAI Files API (for vector store)
      // ALWAYS upload, even with empty text (no threshold)
      if (extractedText !== undefined) {
        try {
          this.logger.log(
            `Uploading extracted text to OpenAI: ${originalName || filename} (${extractedText.length} chars)`,
          );

          // Update status to UPLOADING
          await this.prismaService.document.update({
            where: { id: documentId },
            data: {
              openaiUploadStatus: OpenAIUploadStatus.UPLOADING,
            },
          });

          const textFilename = (originalName || filename).replace(
            /\.pdf$/i,
            '_extracted.txt',
          );
          const textBuffer = Buffer.from(extractedText || '', 'utf-8');

          // Use retry logic for OpenAI upload
          const retryResult = await this.openaiFileService.uploadFileWithRetry(
            textBuffer,
            textFilename,
            'text/plain',
            documentId,
          );

          if (retryResult.success && retryResult.result) {
            // Upload succeeded
            await this.prismaService.document.update({
              where: { id: documentId },
              data: {
                openaiTextFileId: retryResult.result.fileId,
                openaiUploadStatus: OpenAIUploadStatus.COMPLETED,
                openaiRetryCount: retryResult.attempts,
                lastOpenaiUploadAt: new Date(),
              },
            });

            this.logger.log(
              `Text file uploaded to OpenAI successfully: ${retryResult.result.fileId} (${textFilename}) after ${retryResult.attempts} attempt(s)`,
            );
            job.progress(70);
          } else {
            // Upload failed after retries
            throw retryResult.error || new Error('OpenAI upload failed');
          }
        } catch (openaiError) {
          // Mark as failed for background retry
          this.logger.warn(
            `OpenAI upload failed after retries for ${documentId}: ${openaiError.message}`,
            openaiError.stack,
          );

          await this.prismaService.document.update({
            where: { id: documentId },
            data: {
              openaiUploadStatus: OpenAIUploadStatus.FAILED,
              openaiUploadError: openaiError.message,
              openaiRetryCount: { increment: 1 },
              lastOpenaiUploadAt: new Date(),
              uploadHealthStatus: UploadHealthStatus.FAILED,
            },
          });

          // Don't fail the entire job - background recovery will retry
          this.logger.log(
            `Document ${documentId} will be retried by background recovery job`,
          );
        }
      } else {
        this.logger.debug(
          `No text extracted for ${documentId} - skipping OpenAI upload`,
        );
      }

      return {
        documentId,
        extractedText: extractedText || undefined,
        textConfidence,
        pageCount,
        language: 'en', // Will be refined by language detection
        isScannedDocument,
        extractionMethod,
        ocrAttempted,
        ocrConfidence: textConfidence,
      };
    } catch (error) {
      this.logger.error(
        `PDF text extraction failed: ${documentId} - ${error.message}`,
        error.stack,
      );

      // Return partial result for certain error types
      if (error.message.includes('Invalid PDF')) {
        return {
          documentId,
          extractedText: undefined,
          textConfidence: 0,
          pageCount: undefined,
          error: 'Invalid PDF format or corrupted file',
        };
      }

      return {
        documentId,
        extractedText: undefined,
        textConfidence: 0,
        pageCount: undefined,
        error: error.message,
      };
    }
  }

  /**
   * Determine confidentiality level based on document type
   */
  private determineConfidentialityLevel(documentType: string): string {
    const confidentialTypes = [
      'WITNESS_STATEMENT',
      'AFFIDAVIT',
      'EXPERT_REPORT',
      'CORRESPONDENCE',
    ];
    return confidentialTypes.includes(documentType) ? 'CONFIDENTIAL' : 'PUBLIC';
  }

  /**
   * Calculate text extraction confidence based on content quality
   */
  private calculateTextConfidence(text: string): number {
    if (!text || text.trim().length === 0) {
      return 0;
    }

    const textLength = text.length;
    const wordCount = text
      .split(/\s+/)
      .filter((word) => word.length > 0).length;
    const avgWordLength = textLength / wordCount;

    // Basic confidence calculation
    let confidence = 0.5; // Base confidence

    // Longer text generally indicates better extraction
    if (textLength > 1000) confidence += 0.2;
    else if (textLength > 500) confidence += 0.1;

    // Reasonable word count indicates structured text
    if (wordCount > 100) confidence += 0.2;
    else if (wordCount > 50) confidence += 0.1;

    // Average word length in reasonable range
    if (avgWordLength >= 3 && avgWordLength <= 8) confidence += 0.1;

    // Check for common OCR errors or garbled text
    const specialCharRatio = (text.match(/[^\w\s]/g) || []).length / textLength;
    if (specialCharRatio > 0.3) confidence -= 0.2;

    return Math.min(Math.max(confidence, 0), 1);
  }

  /**
   * Process text-based documents
   */
  private async processTextDocument(
    data: DocumentProcessingJobData,
    job: Job,
  ): Promise<ProcessingResult> {
    const { documentId, filename, mimeType, originalName } = data;

    try {
      job.progress(20);

      // Download file from DigitalOcean Spaces
      this.logger.log(`Downloading text document: ${filename}`);
      const buffer = await this.downloadFileWithRetry(filename, 3);

      job.progress(50);

      let extractedText = '';

      // Process based on MIME type
      if (mimeType === 'text/plain') {
        // For plain text files, convert buffer directly to string
        extractedText = buffer.toString('utf-8');
      } else if (mimeType === 'application/rtf') {
        // For RTF files, extract basic text (without formatting)
        extractedText = this.extractTextFromRTF(buffer);
      } else if (
        mimeType ===
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      ) {
        // For DOCX files, use mammoth library
        extractedText = await this.extractTextFromDOCX(buffer, filename);
      } else if (mimeType === 'application/msword') {
        // For DOC files, use word-extractor library
        extractedText = await this.extractTextFromDOC(buffer, filename);
      } else {
        extractedText = `Content from ${originalName}`;
        this.logger.warn(
          `Unsupported document type: ${mimeType} for file: ${filename}`,
        );
      }

      job.progress(80);

      // Calculate confidence based on content
      const textConfidence = this.calculateTextConfidence(extractedText);

      job.progress(100);

      return {
        documentId,
        extractedText: extractedText || undefined,
        textConfidence,
        pageCount: 1, // Text documents typically have 1 logical page
        language: this.detectLanguage(extractedText),
        summary: await this.generateBasicSummary(extractedText),
      };
    } catch (error) {
      this.logger.error(
        `Text document processing failed: ${documentId} - ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Extract text from RTF files (basic implementation)
   */
  private extractTextFromRTF(buffer: Buffer): string {
    const rtfContent = buffer.toString('utf-8');

    // Basic RTF text extraction - remove RTF control codes
    // This is a simplified implementation
    const text = rtfContent
      .replace(/\{\\[^}]*\}/g, '') // Remove RTF control groups
      .replace(/\\[a-zA-Z]+\d*\s?/g, '') // Remove RTF control words
      .replace(/\{|\}/g, '') // Remove remaining braces
      .replace(/\\\\/g, '\\') // Unescape backslashes
      .replace(/\\'/g, "'") // Unescape quotes
      .trim();

    return text;
  }

  /**
   * Extract text from DOCX files using mammoth library
   */
  private async extractTextFromDOCX(
    buffer: Buffer,
    filename: string,
  ): Promise<string> {
    try {
      this.logger.log(`Extracting text from DOCX: ${filename}`);

      // Use mammoth to extract text from DOCX
      const result = await mammoth.extractRawText({ buffer });

      if (result.messages && result.messages.length > 0) {
        // Log any warnings from mammoth
        const warnings = result.messages.filter(
          (msg) => msg.type === 'warning',
        );
        if (warnings.length > 0) {
          this.logger.warn(
            `DOCX extraction warnings for ${filename}:`,
            warnings.map((w) => w.message),
          );
        }
      }

      const extractedText = result.value?.trim() || '';

      this.logger.log(`DOCX extraction completed: ${filename}`, {
        textLength: extractedText.length,
        hasWarnings: result.messages?.length > 0,
      });

      return extractedText;
    } catch (error) {
      this.logger.error(
        `DOCX extraction failed for ${filename}: ${error.message}`,
        error.stack,
      );
      throw new Error(`Failed to extract text from DOCX: ${error.message}`);
    }
  }

  /**
   * Extract text from DOC files using word-extractor library
   */
  private async extractTextFromDOC(
    buffer: Buffer,
    filename: string,
  ): Promise<string> {
    try {
      this.logger.log(`Extracting text from DOC: ${filename}`);

      // Create word extractor instance
      const extractor = new WordExtractor();

      // Extract text from DOC buffer
      const extracted = await extractor.extract(buffer);

      // Get the text content
      const extractedText = extracted.getBody().trim();

      this.logger.log(`DOC extraction completed: ${filename}`, {
        textLength: extractedText.length,
        headers: extracted.getHeaders()?.length || 0,
        footers: extracted.getFooters()?.length || 0,
      });

      return extractedText;
    } catch (error) {
      this.logger.error(
        `DOC extraction failed for ${filename}: ${error.message}`,
        error.stack,
      );
      throw new Error(`Failed to extract text from DOC: ${error.message}`);
    }
  }

  /**
   * Download file with retry mechanism
   */
  private async downloadFileWithRetry(
    filename: string,
    maxRetries: number = 3,
    delay: number = 1000,
  ): Promise<Buffer> {
    let lastError: any;

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        this.logger.log(
          `Downloading file (attempt ${attempt}/${maxRetries}): ${filename}`,
        );

        const buffer = await this.fileStorageService.downloadFile(filename);

        if (attempt > 1) {
          this.logger.log(
            `File download succeeded on attempt ${attempt}: ${filename}`,
          );
        }

        return buffer;
      } catch (error) {
        lastError = error;

        this.logger.warn(
          `File download attempt ${attempt}/${maxRetries} failed: ${filename} - ${error.message}`,
        );

        // Don't retry for certain error types
        if (
          error.message.includes('File not found') ||
          error.message.includes('NoSuchKey')
        ) {
          throw error;
        }

        // If this is the last attempt, throw the error
        if (attempt === maxRetries) {
          break;
        }

        // Wait before retrying (exponential backoff)
        const waitTime = delay * Math.pow(2, attempt - 1);
        this.logger.log(`Waiting ${waitTime}ms before retry...`);
        await new Promise((resolve) => setTimeout(resolve, waitTime));
      }
    }

    // If we get here, all retries failed
    this.logger.error(`All download attempts failed for file: ${filename}`);
    throw lastError;
  }

  /**
   * Detect document language (basic implementation)
   */
  private detectLanguage(text: string): string {
    if (!text || text.trim().length === 0) {
      return 'unknown';
    }

    // Basic language detection - look for Swahili keywords
    const swahiliKeywords = [
      'mahakama',
      'mlalamiko',
      'uamuzi',
      'hukumu',
      'shauri',
      'kesi',
    ];
    const lowerText = text.toLowerCase();

    const swahiliMatches = swahiliKeywords.filter((keyword) =>
      lowerText.includes(keyword),
    ).length;

    return swahiliMatches > 0 ? 'sw' : 'en';
  }

  /**
   * Generate AI-powered summary of document content
   */
  private async generateBasicSummary(text: string): Promise<string> {
    if (!text || text.trim().length === 0) {
      return 'No content available for summary.';
    }

    try {
      // Limit text to 4000 characters for summary generation (to stay within token limits)
      const textForSummary =
        text.length > 4000 ? text.substring(0, 4000) : text;

      const completion = await this.openai.chat.completions.create({
        model: 'gpt-4o-mini',
        messages: [
          {
            role: 'system',
            content:
              'You are a legal document summarization expert. Create concise, informative summaries of legal documents that capture the key information: parties involved, type of case, main issues, and any critical dates or actions.',
          },
          {
            role: 'user',
            content: `Summarize this legal document in 2-3 sentences, focusing on: who the parties are, what type of legal matter it is, and the key issue or action being taken.\n\nDocument:\n${textForSummary}`,
          },
        ],
        temperature: 0.3,
        max_tokens: 150,
      });

      const summary = completion.choices[0].message.content?.trim();
      return summary || 'Summary generation failed.';
    } catch (error) {
      this.logger.warn(`Failed to generate AI summary: ${error.message}`);
      // Fallback to basic truncation
      const summary = text.substring(0, 200).trim();
      return summary.length < text.length ? `${summary}...` : summary;
    }
  }

  /**
   * Check if file is a text document
   */
  private isTextDocument(mimeType: string): boolean {
    const textTypes = [
      'text/plain',
      'application/rtf',
      'application/msword', // DOC files
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document', // DOCX files
    ];
    return textTypes.includes(mimeType);
  }

  /**
   * Update document processing status
   */
  private async updateDocumentStatus(
    documentId: string,
    status: ProcessingStatus,
    error?: string,
  ): Promise<void> {
    try {
      // Get current upload statuses to calculate overall health
      const doc = await this.prismaService.document.findUnique({
        where: { id: documentId },
        select: {
          openaiUploadStatus: true,
          vectorStoreStatus: true,
          caseId: true,
        },
      });

      // Calculate upload health status
      const uploadHealthStatus = UploadStatusHelper.calculateHealthStatus(
        doc?.openaiUploadStatus || null,
        doc?.vectorStoreStatus || null,
        !!doc?.caseId,
      );

      // Check if manual review is needed
      const requiresManualReview =
        status === ProcessingStatus.COMPLETED &&
        uploadHealthStatus === UploadHealthStatus.FAILED;

      await this.prismaService.document.update({
        where: { id: documentId },
        data: {
          processingStatus: status,
          processingError: error || null,
          processedAt:
            status === ProcessingStatus.COMPLETED ? new Date() : null,
          uploadHealthStatus,
          requiresManualReview,
        },
      });

      this.logger.debug(
        `Document ${documentId} status updated: processing=${status}, health=${uploadHealthStatus}`,
      );
    } catch (err) {
      this.logger.error(
        `Failed to update document status: ${documentId}`,
        err.stack,
      );
    }
  }

  /**
   * Update document with processing results
   */
  private async updateDocumentWithResults(
    documentId: string,
    result: ProcessingResult,
  ): Promise<void> {
    try {
      await this.prismaService.document.update({
        where: { id: documentId },
        data: {
          extractedText: result.extractedText,
          textConfidence: result.textConfidence,
          pageCount: result.pageCount,
          language: result.language,
          summary: result.summary,
          keyPoints: result.keyPoints,
          searchableText: result.extractedText, // Copy for full-text search
          // OCR metadata
          isScannedDocument: result.isScannedDocument,
          extractionMethod: result.extractionMethod,
          ocrAttempted: result.ocrAttempted,
          ocrConfidence: result.ocrConfidence,
        },
      });
    } catch (err) {
      this.logger.error(
        `Failed to update document with results: ${documentId}`,
        err.stack,
      );
    }
  }

  /**
   * Update document with text extraction results only
   */
  private async updateDocumentWithTextResults(
    documentId: string,
    result: ProcessingResult,
  ): Promise<void> {
    try {
      await this.prismaService.document.update({
        where: { id: documentId },
        data: {
          extractedText: result.extractedText,
          textConfidence: result.textConfidence,
          searchableText: result.extractedText,
        },
      });
    } catch (err) {
      this.logger.error(
        `Failed to update document with text results: ${documentId}`,
        err.stack,
      );
    }
  }

  /**
   * Add document to case vector store with retry logic
   */
  private async addDocumentToCaseVectorStoreWithRetry(
    documentId: string,
    caseId: string,
    openaiFileId: string,
  ): Promise<void> {
    const retryResult = await this.uploadRetryService.executeWithRetry(
      () => this.addDocumentToCaseVectorStore(documentId, caseId, openaiFileId),
      {
        maxAttempts: 3,
        operationType: 'vector-store-upload',
        documentId,
        exponentialBackoff: true,
      },
    );

    if (!retryResult.success) {
      // Failed after retries - mark for background recovery
      await this.prismaService.document.update({
        where: { id: documentId },
        data: {
          vectorStoreStatus: VectorStoreUploadStatus.FAILED,
          vectorStoreError: retryResult.error?.message || 'Unknown error',
          vectorStoreRetryCount: retryResult.attempts,
          uploadHealthStatus: UploadHealthStatus.FAILED,
        },
      });

      this.logger.warn(
        `Vector store upload failed after ${retryResult.attempts} attempts for document ${documentId}. Background recovery will retry.`,
      );
    }
  }

  /**
   * Add document to case vector store using OpenAI file ID
   * Similar to documents.service.ts implementation but for background processing
   */
  private async addDocumentToCaseVectorStore(
    documentId: string,
    caseId: string,
    openaiFileId: string,
  ): Promise<void> {
    if (!openaiFileId) {
      this.logger.debug(
        `Document ${documentId} has no OpenAI file ID - skipping vector store addition`,
      );
      return;
    }

    try {
      this.logger.debug(
        `Adding document ${documentId} to case ${caseId} vector store`,
      );

      // Check if case already has a vector store and get case data
      const caseData = await this.prismaService.case.findUnique({
        where: { id: caseId },
        select: {
          id: true,
          caseNumber: true,
          title: true,
          type: true,
          vectorStoreId: true,
          assistantId: true,
        },
      });

      if (!caseData) {
        throw new Error(`Case ${caseId} not found`);
      }

      let vectorStoreId = caseData.vectorStoreId;

      // Create vector store if case doesn't have one
      if (!vectorStoreId) {
        try {
          this.logger.debug(`Creating new vector store for case ${caseId}`);

          const vectorStore = await this.vectorStoreService.createVectorStore({
            caseId: caseId,
            name: `Case Documents - ${caseData.caseNumber}`,
            expiresAfter: {
              anchor: 'last_active_at',
              days: 365, // Expire after 1 year of inactivity
            },
          });

          vectorStoreId = vectorStore.id;

          // Save vector store ID to case record
          await this.prismaService.case.update({
            where: { id: caseId },
            data: { vectorStoreId },
          });

          this.logger.log(
            `Created and saved vector store for case ${caseId}: ${vectorStoreId}`,
          );
        } catch (vectorStoreError) {
          this.logger.error(
            `Failed to create vector store for case ${caseId}: ${vectorStoreError.message}`,
            vectorStoreError.stack,
          );
          return;
        }
      } else {
        this.logger.debug(
          `Using existing vector store for case ${caseId}: ${vectorStoreId}`,
        );
      }

      // Add the document file to the vector store with status tracking
      try {
        const vectorStoreFile =
          await this.vectorStoreService.uploadFileToVectorStore(
            vectorStoreId,
            openaiFileId,
          );

        this.logger.log(
          `Document ${documentId} added to vector store: ${vectorStoreFile.id}. Polling for completion...`,
        );

        // Update document with vector store file ID and initial status
        await this.prismaService.document.update({
          where: { id: documentId },
          data: {
            vectorStoreFileId: vectorStoreFile.id,
            vectorStoreStatus: vectorStoreFile.status,
            lastVectorStoreCheck: new Date(),
          },
        });

        // Poll for vector store file processing completion
        try {
          const finalStatus = await this.vectorStoreService.pollFileStatus(
            vectorStoreId,
            vectorStoreFile.id,
            20, // max 20 attempts
            3000, // 3 seconds between polls
          );

          // Update document with final status
          await this.prismaService.document.update({
            where: { id: documentId },
            data: {
              vectorStoreStatus: finalStatus.status,
              vectorStoreError: finalStatus.last_error
                ? `${finalStatus.last_error.code}: ${finalStatus.last_error.message}`
                : null,
              lastVectorStoreCheck: new Date(),
            },
          });

          if (finalStatus.status === 'completed') {
            this.logger.log(
              `Document ${documentId} successfully processed in vector store: ${vectorStoreFile.id}`,
            );
          } else if (finalStatus.status === 'failed') {
            this.logger.error(
              `Vector store file processing failed for document ${documentId}`,
              {
                vectorStoreFileId: vectorStoreFile.id,
                error: finalStatus.last_error,
              },
            );
          }
        } catch (pollError) {
          this.logger.warn(
            `Failed to poll vector store file status: ${pollError.message}`,
          );
          // Document is still in vector store, just couldn't confirm status
        }
      } catch (uploadError) {
        this.logger.warn(
          `Failed to add document ${documentId} to vector store ${vectorStoreId}: ${uploadError.message}`,
          uploadError.stack,
        );

        // Update document with error
        await this.prismaService.document.update({
          where: { id: documentId },
          data: {
            vectorStoreStatus: 'failed',
            vectorStoreError: uploadError.message,
            lastVectorStoreCheck: new Date(),
            vectorStoreRetryCount: { increment: 1 },
          },
        });
      }
    } catch (error) {
      this.logger.error(
        `Error in addDocumentToCaseVectorStore for document ${documentId}, case ${caseId}: ${error.message}`,
        error.stack,
      );
    }
  }

  /**
   * Upload scanned document extracted text to vector store
   * Creates a text file with OCR-extracted content and uploads it to OpenAI
   * @deprecated This method is no longer needed as OpenAI upload happens earlier in the pipeline
   */
  private async uploadScannedDocTextToVectorStore(
    documentId: string,
    caseId: string,
    extractedText: string,
    originalFilename: string,
  ): Promise<void> {
    try {
      this.logger.log(
        `Creating text file for scanned document ${documentId} (${extractedText.length} chars)`,
      );

      // Create a text file from extracted content
      const textFilename = originalFilename.replace(
        /\.[^.]+$/,
        '_extracted.txt',
      );
      const textBuffer = Buffer.from(extractedText, 'utf-8');

      // Upload text file to OpenAI Files API
      this.logger.log(`Uploading extracted text to OpenAI: ${textFilename}`);
      const openaiFile = await this.openaiFileService.uploadFileToOpenAI(
        textBuffer,
        textFilename,
        'text/plain',
      );

      this.logger.log(
        `Extracted text uploaded to OpenAI: ${openaiFile.fileId} (${textFilename})`,
      );

      // Get case to find vector store ID
      const caseData = await this.prismaService.case.findUnique({
        where: { id: caseId },
        select: { vectorStoreId: true },
      });

      if (!caseData?.vectorStoreId) {
        this.logger.warn(
          `Case ${caseId} has no vector store. Skipping vector store upload.`,
        );
        return;
      }

      // Add text file to vector store
      this.logger.log(
        `Adding extracted text to vector store ${caseData.vectorStoreId}`,
      );
      const vectorStoreFile =
        await this.vectorStoreService.uploadFileToVectorStore(
          caseData.vectorStoreId,
          openaiFile.fileId,
        );

      // Poll for completion
      const finalStatus = await this.vectorStoreService.pollFileStatus(
        caseData.vectorStoreId,
        vectorStoreFile.id,
        20,
        3000,
      );

      // Update document with vector store details
      await this.prismaService.document.update({
        where: { id: documentId },
        data: {
          vectorStoreFileId: vectorStoreFile.id,
          vectorStoreStatus: finalStatus.status,
          vectorStoreError: finalStatus.last_error
            ? `${finalStatus.last_error.code}: ${finalStatus.last_error.message}`
            : null,
          lastVectorStoreCheck: new Date(),
        },
      });

      if (finalStatus.status === 'completed') {
        this.logger.log(
          `Scanned document text successfully added to vector store: ${documentId}`,
        );
      } else {
        this.logger.error(
          `Vector store processing failed for scanned document ${documentId}: ${finalStatus.status}`,
          finalStatus.last_error,
        );
      }
    } catch (error) {
      this.logger.error(
        `Failed to upload scanned doc text to vector store: ${documentId}`,
        error.stack,
      );
      throw error;
    }
  }

  // Event handlers for monitoring

  @OnQueueActive()
  onActive(job: Job<DocumentProcessingJobData>) {
    this.logger.log(
      `Processing job started: ${job.id} - Document: ${job.data.documentId}`,
    );

    // Emit progress update
    this.documentProcessingGateway.emitExtractionProgress({
      documentId: job.data.documentId,
      progress: 5,
      message: 'Job started - downloading file',
    });
  }

  @OnQueueCompleted()
  onCompleted(job: Job<DocumentProcessingJobData>, result: ProcessingResult) {
    this.logger.log(
      `Processing job completed: ${job.id} - Document: ${job.data.documentId}`,
    );
  }

  @OnQueueFailed()
  onFailed(job: Job<DocumentProcessingJobData>, err: Error) {
    this.logger.error(
      `Processing job failed: ${job.id} - Document: ${job.data.documentId}`,
      err.stack,
    );

    // Emit failure event if not already emitted
    this.documentProcessingGateway.emitExtractionFailed({
      documentId: job.data.documentId,
      error: err.message,
      stage: 'queue-failed',
    });
  }
}
