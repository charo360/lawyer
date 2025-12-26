import { Injectable, Logger } from '@nestjs/common';
import * as pdfParse from 'pdf-parse';
import * as mammoth from 'mammoth';
import * as WordExtractor from 'word-extractor';
import { ClaudeOCRService } from './claude-ocr.service';

export interface TextExtractionOptions {
  buffer: Buffer;
  filename: string;
  mimeType: string;
}

export interface TextExtractionResult {
  text: string;
  isScannedDocument: boolean;
  extractionMethod: 'native' | 'ocr' | 'claude-ocr' | 'hybrid';
  ocrAttempted: boolean;
  ocrConfidence?: number;
  pageCount?: number;
}

@Injectable()
export class TextExtractionService {
  private readonly logger = new Logger(TextExtractionService.name);
  private readonly ocrThreshold: number;

  constructor(
    private readonly claudeOCRService: ClaudeOCRService,
  ) {
    // Minimum characters extracted before triggering OCR fallback
    this.ocrThreshold = parseInt(process.env.OPENAI_OCR_THRESHOLD || '100', 10);

    const ocrStatus = this.claudeOCRService.isOCREnabled()
      ? 'Claude OCR enabled'
      : 'OCR disabled';

    this.logger.log(
      `Text extraction service initialized. OCR threshold: ${this.ocrThreshold} characters. Status: ${ocrStatus}`,
    );
  }

  /**
   * Extract text from various document formats (backward compatibility)
   */
  async extractText(options: TextExtractionOptions): Promise<string> {
    const result = await this.extractTextWithMetadata(options);
    return result.text;
  }

  /**
   * Extract text from various document formats with metadata
   */
  async extractTextWithMetadata(
    options: TextExtractionOptions,
    documentId?: string,
  ): Promise<TextExtractionResult> {
    const { buffer, filename, mimeType } = options;

    try {
      this.logger.log(`Extracting text from ${filename} (${mimeType})`);

      // Extract based on MIME type
      if (mimeType === 'application/pdf') {
        return await this.extractTextFromPDF(buffer, filename, documentId);
      } else if (mimeType === 'text/plain') {
        return {
          text: buffer.toString('utf-8'),
          isScannedDocument: false,
          extractionMethod: 'native',
          ocrAttempted: false,
        };
      } else if (
        mimeType ===
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      ) {
        const text = await this.extractTextFromDOCX(buffer, filename);
        return {
          text,
          isScannedDocument: false,
          extractionMethod: 'native',
          ocrAttempted: false,
        };
      } else if (mimeType === 'application/msword') {
        const text = await this.extractTextFromDOC(buffer, filename);
        return {
          text,
          isScannedDocument: false,
          extractionMethod: 'native',
          ocrAttempted: false,
        };
      } else if (mimeType === 'application/rtf') {
        const text = this.extractTextFromRTF(buffer);
        return {
          text,
          isScannedDocument: false,
          extractionMethod: 'native',
          ocrAttempted: false,
        };
      } else if (
        mimeType.startsWith('image/') ||
        ['jpg', 'jpeg', 'png', 'gif', 'bmp'].some((ext) =>
          filename.toLowerCase().endsWith(ext),
        )
      ) {
        // For images, use Claude OCR only
        if (this.claudeOCRService.isOCREnabled()) {
          this.logger.log(`Using Claude OCR for image file: ${filename}`);
          try {
            const extractedText =
              await this.claudeOCRService.extractTextFromImageBuffer(
                buffer,
                filename,
              );
            return {
              text: extractedText,
              isScannedDocument: true,
              extractionMethod: 'claude-ocr',
              ocrAttempted: true,
              ocrConfidence: 0.85, // Default confidence for Claude image extraction
            };
          } catch (claudeError) {
            this.logger.error(
              `Claude OCR failed for image ${filename}: ${claudeError.message}`,
            );
            return {
              text: '',
              isScannedDocument: true,
              extractionMethod: 'claude-ocr',
              ocrAttempted: true,
              ocrConfidence: 0,
            };
          }
        } else {
          this.logger.warn(
            `Claude OCR is not enabled for ${filename}. Enable Claude OCR (ENABLE_CLAUDE_OCR=true)`,
          );
          return {
            text: '',
            isScannedDocument: true,
            extractionMethod: 'native',
            ocrAttempted: false,
          };
        }
      } else {
        this.logger.warn(
          `Unsupported document type: ${mimeType} for file: ${filename}`,
        );
        return {
          text: '',
          isScannedDocument: false,
          extractionMethod: 'native',
          ocrAttempted: false,
        };
      }
    } catch (error) {
      this.logger.error(
        `Text extraction failed for ${filename}: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Extract text from PDF files
   */
  private async extractTextFromPDF(
    buffer: Buffer,
    filename: string,
    documentId?: string,
  ): Promise<TextExtractionResult> {
    try {
      this.logger.log(`Parsing PDF content: ${filename}`);
      const pdfData = await pdfParse(buffer);
      const nativeText = pdfData.text?.trim() || '';
      const pageCount = pdfData.numpages || 0;

      this.logger.log(`PDF extraction completed: ${filename}`, {
        textLength: nativeText.length,
        pageCount,
      });

      // Check if extraction was successful (sufficient text extracted)
      if (nativeText.length < this.ocrThreshold) {
        this.logger.warn(
          `Insufficient text extracted from PDF (${nativeText.length} chars < ${this.ocrThreshold} threshold). PDF may be scanned/image-based. Using Claude OCR.`,
        );

        // Use Claude OCR (only OCR method now)
        if (this.claudeOCRService.isOCREnabled()) {
          this.logger.log(
            `Attempting Claude PDF extraction for ${filename} (${pageCount} pages)...`,
          );

          try {
            // Determine if we need chunked processing
            const chunkThreshold = parseInt(
              process.env.CHUNK_PROCESSING_THRESHOLD || '5',
              10,
            );

            if (pageCount > chunkThreshold) {
              this.logger.log(
                `Using chunked processing for ${filename} (${pageCount} pages > ${chunkThreshold} threshold)`,
              );

              // Use chunked processing for large documents
              const claudeResult =
                await this.claudeOCRService.extractTextFromPDFChunked(
                  buffer,
                  filename,
                  documentId,
                );

              this.logger.log(
                `Claude chunked OCR successful: ${claudeResult.text.length} characters extracted from ${claudeResult.totalChunks} chunks (confidence: ${(claudeResult.confidence * 100).toFixed(1)}%)`,
              );

              return {
                text: claudeResult.text,
                isScannedDocument: true,
                extractionMethod: 'claude-ocr',
                ocrAttempted: true,
                ocrConfidence: claudeResult.confidence,
                pageCount: claudeResult.pageCount,
              };
            } else {
              this.logger.log(
                `Using standard processing for ${filename} (${pageCount} pages ≤ ${chunkThreshold} threshold)`,
              );

              // Use standard processing for small documents
              const claudeResult = await this.claudeOCRService.extractTextFromPDF(
                buffer,
                filename,
              );

              this.logger.log(
                `Claude OCR successful: ${claudeResult.text.length} characters extracted from ${claudeResult.pageCount} pages (confidence: ${(claudeResult.confidence * 100).toFixed(1)}%)`,
              );

              return {
                text: claudeResult.text,
                isScannedDocument: true,
                extractionMethod: 'claude-ocr',
                ocrAttempted: true,
                ocrConfidence: claudeResult.confidence,
                pageCount: claudeResult.pageCount,
              };
            }
          } catch (claudeError) {
            this.logger.error(
              `Claude OCR failed for ${filename}: ${claudeError.message}`,
            );

            // Return native text if Claude fails
            return {
              text: nativeText,
              isScannedDocument: true,
              extractionMethod: 'native',
              ocrAttempted: true,
              ocrConfidence: 0,
              pageCount,
            };
          }
        } else {
          this.logger.warn(
            `Claude OCR is not enabled. Enable it by setting ENABLE_CLAUDE_OCR=true and ANTHROPIC_API_KEY`,
          );
          return {
            text: nativeText,
            isScannedDocument: true,
            extractionMethod: 'native',
            ocrAttempted: false,
            pageCount,
          };
        }
      }

      // Sufficient text extracted natively
      return {
        text: nativeText,
        isScannedDocument: false,
        extractionMethod: 'native',
        ocrAttempted: false,
        pageCount,
      };
    } catch (error) {
      this.logger.error(
        `PDF text extraction failed: ${filename} - ${error.message}`,
      );
      throw error;
    }
  }

  /**
   * Extract text from DOCX files
   */
  private async extractTextFromDOCX(
    buffer: Buffer,
    filename: string,
  ): Promise<string> {
    try {
      this.logger.log(`Extracting text from DOCX: ${filename}`);
      const result = await mammoth.extractRawText({ buffer });
      const extractedText = result.value?.trim() || '';

      if (result.messages && result.messages.length > 0) {
        this.logger.warn(
          `DOCX extraction warnings: ${filename}`,
          result.messages,
        );
      }

      this.logger.log(`DOCX extraction completed: ${filename}`, {
        textLength: extractedText.length,
      });

      return extractedText;
    } catch (error) {
      this.logger.error(
        `DOCX text extraction failed: ${filename} - ${error.message}`,
      );
      throw error;
    }
  }

  /**
   * Extract text from DOC files
   */
  private async extractTextFromDOC(
    buffer: Buffer,
    filename: string,
  ): Promise<string> {
    try {
      this.logger.log(`Extracting text from DOC: ${filename}`);
      const extractor = new WordExtractor();
      const extracted = await extractor.extract(buffer);
      const extractedText = extracted.getBody()?.trim() || '';

      this.logger.log(`DOC extraction completed: ${filename}`, {
        textLength: extractedText.length,
      });

      return extractedText;
    } catch (error) {
      this.logger.error(
        `DOC text extraction failed: ${filename} - ${error.message}`,
      );
      throw error;
    }
  }

  /**
   * Extract text from RTF files
   */
  private extractTextFromRTF(buffer: Buffer): string {
    try {
      const text = buffer.toString('utf-8');
      // Basic RTF text extraction (removes RTF formatting codes)
      const extractedText = text
        .replace(/\\par\s/g, '\n')
        .replace(/\{\*?\\[^{}]+}|[{}]|\\\n?[A-Za-z]+\n?(?:-?\d+)?[ ]?/g, '')
        .replace(/\\'[0-9a-fA-F]{2}/g, '')
        .trim();

      this.logger.log('RTF extraction completed', {
        textLength: extractedText.length,
      });

      return extractedText;
    } catch (error) {
      this.logger.error(`RTF text extraction failed: ${error.message}`);
      throw error;
    }
  }

  /**
   * Calculate text extraction confidence based on content quality
   */
  calculateTextConfidence(text: string): number {
    if (!text || text.trim().length === 0) {
      return 0;
    }

    const textLength = text.length;
    const wordCount = text
      .split(/\s+/)
      .filter((word) => word.length > 0).length;
    const avgWordLength = textLength / wordCount;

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
}
