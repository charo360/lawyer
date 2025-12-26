import { Injectable, Logger } from '@nestjs/common';
import { CaseAnalyzerService } from '../../ai/services/case-analyzer.service';
import { TextExtractionService } from './text-extraction.service';

export interface DocumentTypeDetectionResult {
  documentType: string;
  confidence: number;
  reasoning?: string;
  suggestedCategory?: string;
  alternativeTypes?: Array<{
    documentType: string;
    confidence: number;
  }>;
}

@Injectable()
export class DocumentTypeDetectionService {
  private readonly logger = new Logger(DocumentTypeDetectionService.name);

  constructor(
    private readonly caseAnalyzerService: CaseAnalyzerService,
    private readonly textExtractionService: TextExtractionService,
  ) {}

  /**
   * Detect document type from a file buffer
   */
  async detectDocumentTypeFromBuffer(
    buffer: Buffer,
    originalName: string,
    mimeType: string,
  ): Promise<DocumentTypeDetectionResult> {
    try {
      this.logger.log('Starting document type detection from buffer', {
        originalName,
        mimeType,
        bufferSize: buffer.length,
      });

      // Extract text from the document
      const extractedText = await this.textExtractionService.extractText({
        buffer,
        filename: originalName,
        mimeType,
      });

      if (!extractedText || extractedText.length < 10) {
        this.logger.warn(
          'Insufficient text extracted for classification',
          originalName,
        );
        return {
          documentType: 'Other',
          confidence: 0.0,
          reasoning: 'Unable to extract sufficient text from document',
        };
      }

      // Use AI to classify the document
      const classificationResult =
        await this.caseAnalyzerService.classifyDocument(
          extractedText,
          originalName,
        );

      // Build the result with additional metadata
      const result: DocumentTypeDetectionResult = {
        documentType: classificationResult.documentType,
        confidence: classificationResult.confidence,
        suggestedCategory: this.suggestCategory(
          classificationResult.documentType,
        ),
      };

      // Add reasoning if available
      if ((classificationResult as any).reasoning) {
        result.reasoning = (classificationResult as any).reasoning;
      }

      this.logger.log('Document type detected', {
        originalName,
        ...result,
      });

      return result;
    } catch (error) {
      this.logger.error(
        `Document type detection failed for ${originalName}`,
        error.stack,
      );
      return {
        documentType: 'Other',
        confidence: 0.0,
        reasoning: `Detection failed: ${error.message}`,
      };
    }
  }

  /**
   * Detect document type from text content
   */
  async detectDocumentTypeFromText(
    text: string,
    filename?: string,
  ): Promise<DocumentTypeDetectionResult> {
    try {
      this.logger.log('Starting document type detection from text', {
        filename,
        textLength: text.length,
      });

      if (!text || text.length < 10) {
        return {
          documentType: 'Other',
          confidence: 0.0,
          reasoning: 'Insufficient text provided for classification',
        };
      }

      // Use AI to classify the document
      const classificationResult =
        await this.caseAnalyzerService.classifyDocument(
          text,
          filename || 'unknown.txt',
        );

      // Build the result with additional metadata
      const result: DocumentTypeDetectionResult = {
        documentType: classificationResult.documentType,
        confidence: classificationResult.confidence,
        suggestedCategory: this.suggestCategory(
          classificationResult.documentType,
        ),
      };

      // Add reasoning if available
      if ((classificationResult as any).reasoning) {
        result.reasoning = (classificationResult as any).reasoning;
      }

      this.logger.log('Document type detected from text', result);

      return result;
    } catch (error) {
      this.logger.error(
        'Document type detection failed from text',
        error.stack,
      );
      return {
        documentType: 'Other',
        confidence: 0.0,
        reasoning: `Detection failed: ${error.message}`,
      };
    }
  }

  /**
   * Suggest a category based on document type
   * Uses pattern matching to categorize free-form document types
   */
  private suggestCategory(documentType: string): string {
    if (!documentType) return 'Miscellaneous';

    // Normalize for comparison
    const normalizedType = documentType.toLowerCase();

    // Pattern-based categorization
    if (normalizedType.includes('plaint') || normalizedType.includes('defence') || normalizedType.includes('reply')) {
      return 'Pleadings';
    }
    if (normalizedType.includes('affidavit') || normalizedType.includes('witness') || normalizedType.includes('expert report') || normalizedType.includes('documentary evidence')) {
      return 'Evidence';
    }
    if (normalizedType.includes('application') || normalizedType.includes('motion') || normalizedType.includes('objection') || normalizedType.includes('urgency')) {
      return 'Applications';
    }
    if (normalizedType.includes('ruling') || normalizedType.includes('judgment')) {
      return 'Court Decisions';
    }
    if (normalizedType.includes('decree') || normalizedType.includes('order') || normalizedType.includes('directive')) {
      return 'Court Orders';
    }
    if (normalizedType.includes('service')) {
      return 'Service';
    }
    if (normalizedType.includes('appeal')) {
      return 'Appeals';
    }
    if (normalizedType.includes('execution')) {
      return 'Enforcement';
    }
    if (normalizedType.includes('transcript') || normalizedType.includes('record')) {
      return 'Court Records';
    }
    if (normalizedType.includes('correspondence') || normalizedType.includes('letter') || normalizedType.includes('notice')) {
      return 'Correspondence';
    }
    if (normalizedType.includes('summary')) {
      return 'Administrative';
    }
    if (normalizedType.includes('submission')) {
      return 'Arguments';
    }

    return 'Miscellaneous';
  }

  /**
   * Validate if the detected document type matches expected type
   */
  validateDocumentType(
    detectedType: string,
    expectedType: string,
    confidence: number,
  ): {
    isValid: boolean;
    shouldUseDetected: boolean;
    reason: string;
  } {
    // Normalize types for comparison (case-insensitive)
    const normalizedDetected = detectedType?.toLowerCase().trim();
    const normalizedExpected = expectedType?.toLowerCase().trim();

    // If types match, always valid
    if (normalizedDetected === normalizedExpected) {
      return {
        isValid: true,
        shouldUseDetected: false,
        reason: 'Detected type matches expected type',
      };
    }

    // If confidence is high and types don't match, suggest using detected type
    if (confidence >= 0.8) {
      return {
        isValid: false,
        shouldUseDetected: true,
        reason: `High confidence (${(confidence * 100).toFixed(0)}%) detection suggests document is ${detectedType}, not ${expectedType}`,
      };
    }

    // If confidence is moderate, warn but allow expected type
    if (confidence >= 0.5) {
      return {
        isValid: true,
        shouldUseDetected: false,
        reason: `Moderate confidence detection. Using provided type ${expectedType}`,
      };
    }

    // Low confidence, use expected type
    return {
      isValid: true,
      shouldUseDetected: false,
      reason: `Low confidence detection. Using provided type ${expectedType}`,
    };
  }
}
