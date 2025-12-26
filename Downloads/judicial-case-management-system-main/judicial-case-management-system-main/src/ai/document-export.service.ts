import { Injectable, Logger } from '@nestjs/common';

export interface DocxConversionOptions {
  title?: string;
  caseNumber?: string;
  documentType?: string;
  version?: number;
  createdAt?: Date;
}

@Injectable()
export class DocumentExportService {
  private readonly logger = new Logger(DocumentExportService.name);

  /**
   * Convert markdown content to DOCX format with legal document styling
   */
  async convertMarkdownToDocx(
    markdown: string,
    options: DocxConversionOptions = {},
  ): Promise<Buffer> {
    try {
      this.logger.log(
        `Converting markdown to DOCX for ${options.title || 'document'}`,
      );

      // Prepare document header if metadata is provided
      let documentContent = markdown;
      if (options.title || options.caseNumber) {
        const header = this.generateDocumentHeader(options);
        documentContent = `${header}\n\n${markdown}`;
      }

      // Configure DOCX styling for legal documents
      const docxOptions = {
        documentType: 'document' as const,
        style: {
          // Title styling
          titleSize: 32, // 16pt (doubled for half-points)

          // Heading sizes (doubled for half-points)
          heading1Size: 28, // 14pt
          heading2Size: 26, // 13pt
          heading3Size: 24, // 12pt
          heading4Size: 22, // 11pt
          heading5Size: 20, // 10pt

          // Spacing
          headingSpacing: 12, // Space after headings
          paragraphSpacing: 10, // Space after paragraphs
          lineSpacing: 1.15, // Line height multiplier

          // Paragraph settings
          paragraphSize: 22, // 11pt (doubled)
          paragraphAlignment: 'JUSTIFIED' as const,

          // Heading alignment
          headingAlignment: 'LEFT' as const,

          // Text direction
          direction: 'LTR' as const,
        },
      };

      // Convert markdown to DOCX using dynamic import
      const { convertMarkdownToDocx } = await import('@mohtasham/md-to-docx');
      const blob = await convertMarkdownToDocx(documentContent, docxOptions);

      // Convert Blob to Buffer for Node.js
      const arrayBuffer = await blob.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);

      this.logger.log('Successfully converted markdown to DOCX');
      return buffer;
    } catch (error) {
      this.logger.error(`Failed to convert markdown to DOCX: ${error.message}`);
      throw new Error(`Document conversion failed: ${error.message}`);
    }
  }

  /**
   * Generate a professional header for the document
   */
  private generateDocumentHeader(options: DocxConversionOptions): string {
    const parts: string[] = [];

    if (options.caseNumber) {
      parts.push(`**Case Number:** ${options.caseNumber}`);
    }

    if (options.documentType) {
      parts.push(`**Document Type:** ${options.documentType}`);
    }

    if (options.version) {
      parts.push(`**Version:** ${options.version}`);
    }

    if (options.createdAt) {
      const dateStr = options.createdAt.toLocaleDateString('en-KE', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      });
      parts.push(`**Date:** ${dateStr}`);
    }

    if (parts.length > 0) {
      return parts.join('  \n') + '\n\n---';
    }

    return '';
  }

  /**
   * Get MIME type for DOCX files
   */
  getDocxMimeType(): string {
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  }
}
