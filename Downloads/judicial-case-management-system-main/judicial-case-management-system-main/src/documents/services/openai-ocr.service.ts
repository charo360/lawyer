import { Injectable, Logger } from '@nestjs/common';
import { OpenAI } from 'openai';
import { createCanvas, DOMMatrix } from '@napi-rs/canvas';

// Polyfill DOMMatrix for PDF.js in Node.js environment
if (typeof globalThis.DOMMatrix === 'undefined') {
  (globalThis as any).DOMMatrix = DOMMatrix;
}

export interface OCRResult {
  text: string;
  confidence: number;
  pageCount: number;
  method: 'openai-vision';
}

@Injectable()
export class OpenAIOCRService {
  private readonly logger = new Logger(OpenAIOCRService.name);
  private readonly openai: OpenAI;
  private readonly isEnabled: boolean;

  constructor() {
    this.openai = new OpenAI({
      apiKey: process.env.OPENAI_API_KEY,
    });

    // Check if OpenAI OCR fallback is enabled
    this.isEnabled =
      process.env.ENABLE_OPENAI_OCR_FALLBACK?.toLowerCase() === 'true';

    if (this.isEnabled) {
      this.logger.log('OpenAI OCR fallback is enabled');
    } else {
      this.logger.log(
        'OpenAI OCR fallback is disabled. Set ENABLE_OPENAI_OCR_FALLBACK=true to enable',
      );
    }
  }

  /**
   * Check if OpenAI OCR is enabled
   */
  isOCREnabled(): boolean {
    return this.isEnabled;
  }

  /**
   * Extract text from PDF using OpenAI Vision API
   * Converts PDF pages to images and sends to GPT-4o-mini for OCR
   */
  async extractTextFromPDF(
    buffer: Buffer,
    filename: string,
  ): Promise<OCRResult> {
    try {
      this.logger.log(
        `Starting OpenAI OCR extraction for PDF: ${buffer.length} bytes)`,
      );

      if (!this.isEnabled) {
        throw new Error(
          'OpenAI OCR is disabled. Enable it by setting ENABLE_OPENAI_OCR_FALLBACK=true',
        );
      }

      // Dynamically import PDF.js to ensure polyfills are applied first
      const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');

      // Load PDF using PDF.js
      this.logger.log(`Loading PDF with PDF.js: ${filename}`);

      const loadingTask = pdfjsLib.getDocument({
        data: new Uint8Array(buffer),
        // Disable worker to avoid issues in Node.js environment
        useWorkerFetch: false,
        isEvalSupported: false,
        useSystemFonts: true,
      });

      const pdfDocument = await loadingTask.promise;
      const totalPages = pdfDocument.numPages;

      this.logger.log(
        `Converting ${totalPages} PDF pages to images using PDF.js`,
      );

      // Extract text from each page
      const pageTexts: string[] = [];

      for (let pageNumber = 1; pageNumber <= totalPages; pageNumber++) {
        try {
          this.logger.debug(`Processing page ${pageNumber}/${totalPages}`);

          // Get the page
          const page = await pdfDocument.getPage(pageNumber);

          // Get viewport with scale for better quality
          const scale = 2.0; // 2x resolution for better OCR accuracy
          const viewport = page.getViewport({ scale });

          // Create canvas
          const canvas = createCanvas(viewport.width, viewport.height);
          const context = canvas.getContext('2d');

          // Render PDF page to canvas
          const renderContext = {
            canvasContext: context as any,
            viewport: viewport,
            canvas: canvas as any,
          };

          await page.render(renderContext).promise;

          // Convert canvas to base64 PNG
          const base64Image = canvas.toBuffer('image/png').toString('base64');

          // Extract text from image using OpenAI Vision
          const pageText = await this.extractTextFromImage(
            base64Image,
            `${filename} - Page ${pageNumber}`,
          );

          if (pageText && pageText.trim().length > 0) {
            pageTexts.push(`\n--- Page ${pageNumber} ---\n${pageText.trim()}`);
            this.logger.debug(
              `Extracted ${pageText.length} characters from page ${pageNumber}`,
            );
          } else {
            this.logger.warn(`No text extracted from page ${pageNumber}`);
          }
        } catch (pageError) {
          this.logger.error(
            `Error processing page ${pageNumber}: ${pageError.message}`,
          );
          // Continue with next page even if one fails
        }
      }

      // Clean up PDF document
      await pdfDocument.destroy();

      // Combine all page texts
      const fullText = pageTexts.join('\n\n');

      // Calculate confidence based on how many pages had text
      const pagesWithText = pageTexts.length;
      const confidence = Math.min(
        0.95,
        0.5 + (pagesWithText / totalPages) * 0.45,
      );

      this.logger.log(
        `OpenAI OCR completed: ${fullText.length} characters extracted from ${pagesWithText}/${totalPages} pages`,
      );

      return {
        text: fullText,
        confidence,
        pageCount: totalPages,
        method: 'openai-vision',
      };
    } catch (error) {
      this.logger.error(
        `OpenAI OCR extraction failed for ${filename}: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Extract text from a single image using OpenAI Vision API
   */
  private async extractTextFromImage(
    base64Image: string,
    description: string,
  ): Promise<string> {
    try {
      this.logger.debug(`Sending image to OpenAI Vision API: ${description}`);

      const response = await this.openai.chat.completions.create({
        model: 'gpt-4o-mini', // Cost-effective model for OCR
        messages: [
          {
            role: 'system',
            content: `You are an expert OCR system specializing in Kenyan legal documents. Extract ALL text from the image with perfect accuracy, maintaining formatting, structure, and legal terminology. Preserve:
- Document headers and titles
- Party names and case numbers
- Paragraphs and numbering
- Legal citations and references
- Dates and signatures
- Any handwritten notes or annotations

Return ONLY the extracted text, nothing else. If the image is blank or unreadable, return an empty response.`,
          },
          {
            role: 'user',
            content: [
              {
                type: 'text',
                text: 'Extract all text from this legal document image. Maintain exact formatting and structure.',
              },
              {
                type: 'image_url',
                image_url: {
                  url: `data:image/png;base64,${base64Image}`,
                  detail: 'high', // Use high detail for better OCR accuracy
                },
              },
            ],
          },
        ],
        temperature: 0.1, // Low temperature for consistent, accurate extraction
        max_tokens: 4096, // Allow for long documents
      });

      const extractedText = response.choices[0]?.message?.content || '';

      this.logger.debug(
        `OpenAI Vision extracted ${extractedText.length} characters from ${description}`,
      );

      return extractedText;
    } catch (error) {
      this.logger.error(
        `Failed to extract text from image ${description}: ${error.message}`,
      );
      throw error;
    }
  }

  /**
   * Extract text from a single image buffer (for standalone image files)
   */
  async extractTextFromImageBuffer(
    buffer: Buffer,
    filename: string,
  ): Promise<string> {
    try {
      this.logger.log(`Extracting text from image file: ${filename}`);

      if (!this.isEnabled) {
        throw new Error(
          'OpenAI OCR is disabled. Enable it by setting ENABLE_OPENAI_OCR_FALLBACK=true',
        );
      }

      // Convert buffer to base64
      const base64Image = buffer.toString('base64');

      // Extract text using Vision API
      const text = await this.extractTextFromImage(base64Image, filename);

      this.logger.log(
        `Extracted ${text.length} characters from image: ${filename}`,
      );

      return text;
    } catch (error) {
      this.logger.error(
        `Failed to extract text from image ${filename}: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }
}
