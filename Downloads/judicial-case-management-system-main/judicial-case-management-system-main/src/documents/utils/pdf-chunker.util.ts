import { PDFDocument } from 'pdf-lib';
import { Logger } from '@nestjs/common';

export interface ChunkInfo {
  chunkIndex: number;
  startPage: number;
  endPage: number;
  totalPages: number;
  buffer: Buffer;
}

export interface ChunkingStrategy {
  totalPages: number;
  chunkSize: number;
  totalChunks: number;
  shouldChunk: boolean;
}

/**
 * PDF Chunking Utility
 *
 * Handles splitting large PDF documents into manageable chunks for processing.
 * Uses dynamic chunk sizing based on document length to optimize processing time.
 */
export class PdfChunker {
  private static readonly logger = new Logger(PdfChunker.name);

  // Configuration from environment variables
  private static readonly CHUNK_THRESHOLD = parseInt(
    process.env.CHUNK_PROCESSING_THRESHOLD || '5',
    10,
  );

  private static readonly CHUNK_SIZE_TIER_1 = parseInt(
    process.env.CHUNK_SIZE_TIER_1 || '5',
    10,
  ); // 6-20 pages
  private static readonly CHUNK_SIZE_TIER_2 = parseInt(
    process.env.CHUNK_SIZE_TIER_2 || '7',
    10,
  ); // 21-50 pages
  private static readonly CHUNK_SIZE_TIER_3 = parseInt(
    process.env.CHUNK_SIZE_TIER_3 || '10',
    10,
  ); // 51-100 pages
  private static readonly CHUNK_SIZE_TIER_4 = parseInt(
    process.env.CHUNK_SIZE_TIER_4 || '15',
    10,
  ); // 100+ pages

  /**
   * Get the total number of pages in a PDF document
   */
  static async getPageCount(buffer: Buffer): Promise<number> {
    try {
      const pdfDoc = await PDFDocument.load(buffer);
      const pageCount = pdfDoc.getPageCount();
      this.logger.log(`PDF contains ${pageCount} pages`);
      return pageCount;
    } catch (error) {
      this.logger.error(`Failed to get page count: ${error.message}`);
      throw new Error(`Failed to read PDF page count: ${error.message}`);
    }
  }

  /**
   * Determine the optimal chunk size based on document length
   *
   * Dynamic sizing strategy:
   * - 6-20 pages: 5 pages per chunk
   * - 21-50 pages: 7 pages per chunk
   * - 51-100 pages: 10 pages per chunk
   * - 100+ pages: 15 pages per chunk
   */
  static determineChunkSize(totalPages: number): number {
    if (totalPages <= 20) {
      return this.CHUNK_SIZE_TIER_1; // 5 pages
    } else if (totalPages <= 50) {
      return this.CHUNK_SIZE_TIER_2; // 7 pages
    } else if (totalPages <= 100) {
      return this.CHUNK_SIZE_TIER_3; // 10 pages
    } else {
      return this.CHUNK_SIZE_TIER_4; // 15 pages
    }
  }

  /**
   * Determine the chunking strategy for a document
   */
  static async determineStrategy(buffer: Buffer): Promise<ChunkingStrategy> {
    const totalPages = await this.getPageCount(buffer);
    const shouldChunk = totalPages > this.CHUNK_THRESHOLD;

    if (!shouldChunk) {
      this.logger.log(
        `Document has ${totalPages} pages (≤ ${this.CHUNK_THRESHOLD}), processing as single document`,
      );
      return {
        totalPages,
        chunkSize: totalPages,
        totalChunks: 1,
        shouldChunk: false,
      };
    }

    const chunkSize = this.determineChunkSize(totalPages);
    const totalChunks = Math.ceil(totalPages / chunkSize);

    this.logger.log(
      `Document has ${totalPages} pages, splitting into ${totalChunks} chunks of ~${chunkSize} pages each`,
    );

    return {
      totalPages,
      chunkSize,
      totalChunks,
      shouldChunk: true,
    };
  }

  /**
   * Split a PDF into chunks based on page ranges
   *
   * @param buffer - The PDF buffer to split
   * @returns Array of chunk information including buffers for each chunk
   */
  static async splitIntoChunks(buffer: Buffer): Promise<ChunkInfo[]> {
    const strategy = await this.determineStrategy(buffer);

    if (!strategy.shouldChunk) {
      // Return single chunk for small documents
      return [
        {
          chunkIndex: 0,
          startPage: 1,
          endPage: strategy.totalPages,
          totalPages: strategy.totalPages,
          buffer: buffer,
        },
      ];
    }

    const chunks: ChunkInfo[] = [];
    const pdfDoc = await PDFDocument.load(buffer);

    for (let i = 0; i < strategy.totalChunks; i++) {
      const startPage = i * strategy.chunkSize + 1;
      const endPage = Math.min(
        (i + 1) * strategy.chunkSize,
        strategy.totalPages,
      );

      this.logger.debug(
        `Creating chunk ${i + 1}/${strategy.totalChunks}: pages ${startPage}-${endPage}`,
      );

      const chunkDoc = await this.extractPageRange(
        pdfDoc,
        startPage - 1,
        endPage - 1,
      );
      const chunkBuffer = Buffer.from(await chunkDoc.save());

      chunks.push({
        chunkIndex: i,
        startPage,
        endPage,
        totalPages: strategy.totalPages,
        buffer: chunkBuffer,
      });
    }

    this.logger.log(
      `Successfully split PDF into ${chunks.length} chunks`,
    );

    return chunks;
  }

  /**
   * Extract a range of pages from a PDF document
   *
   * @param sourcePdf - The source PDF document
   * @param startIndex - Starting page index (0-based)
   * @param endIndex - Ending page index (0-based, inclusive)
   */
  private static async extractPageRange(
    sourcePdf: PDFDocument,
    startIndex: number,
    endIndex: number,
  ): Promise<PDFDocument> {
    const newPdf = await PDFDocument.create();

    for (let i = startIndex; i <= endIndex; i++) {
      const [copiedPage] = await newPdf.copyPages(sourcePdf, [i]);
      newPdf.addPage(copiedPage);
    }

    return newPdf;
  }

  /**
   * Calculate progress percentage based on completed chunks
   */
  static calculateProgress(
    completedChunks: number,
    totalChunks: number,
  ): number {
    if (totalChunks === 0) return 0;
    return Math.round((completedChunks / totalChunks) * 100);
  }

  /**
   * Get a human-readable description of processing progress
   */
  static getProgressDescription(
    chunkIndex: number,
    chunk: ChunkInfo,
  ): string {
    return `Processing pages ${chunk.startPage}-${chunk.endPage} of ${chunk.totalPages}`;
  }
}
