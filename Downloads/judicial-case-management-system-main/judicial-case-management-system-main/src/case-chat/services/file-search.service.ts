import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { OpenAI } from 'openai';

export interface FileSearchResult {
  id: string;
  type: 'file_citation' | 'file_search' | 'document_reference';
  filename?: string;
  documentId?: string;
  title?: string;
  snippet?: string;
  pageNumber?: number;
  citation?: string;
  confidence?: number;
  relevanceScore?: number;
  sourceUrl?: string;
  isClickable?: boolean;
  metadata?: {
    documentType?: string;
    uploadDate?: string;
    fileSize?: number;
    mimeType?: string;
  };
}

export interface SearchRanking {
  totalResults: number;
  hasRelevantDocuments: boolean;
  averageConfidence: number;
  topSources: FileSearchResult[];
  noResultsReason?: string;
  searchSuggestions?: string[];
}

@Injectable()
export class FileSearchService {
  private readonly logger = new Logger(FileSearchService.name);
  private readonly openai: OpenAI;

  constructor(private readonly prisma: PrismaService) {
    this.openai = new OpenAI({
      apiKey: process.env.OPENAI_API_KEY,
    });
  }

  /**
   * Enhanced citation extraction from OpenAI assistant responses
   */
  async extractCitationsFromRun(
    threadId: string,
    runId: string,
  ): Promise<FileSearchResult[]> {
    try {
      this.logger.debug(
        `Extracting citations from run ${runId} in thread ${threadId}`,
      );

      // Get messages from the thread
      const messages = await this.openai.beta.threads.messages.list(threadId, {
        run_id: runId,
        order: 'desc',
        limit: 10,
      });

      const sources: FileSearchResult[] = [];

      for (const message of messages.data) {
        if (message.role === 'assistant' && message.content) {
          for (const contentItem of message.content) {
            if (contentItem.type === 'text') {
              const annotations = contentItem.text.annotations || [];

              for (const annotation of annotations) {
                const source = await this.processAnnotation(
                  annotation,
                  contentItem.text.value,
                );
                if (source) {
                  sources.push(source);
                }
              }
            }
          }
        }
      }

      // Remove duplicates and rank results
      const rankedSources = await this.rankAndDeduplicateSources(sources);

      this.logger.debug(
        `Extracted ${rankedSources.length} citations from run ${runId}`,
      );

      return rankedSources;
    } catch (error) {
      this.logger.error(
        `Failed to extract citations from run ${runId}: ${error.message}`,
        error.stack,
      );
      return [];
    }
  }

  /**
   * Process individual annotation from OpenAI response
   */
  private async processAnnotation(
    annotation: any,
    fullText: string,
  ): Promise<FileSearchResult | null> {
    try {
      if (annotation.type === 'file_citation') {
        return this.processFileCitation(annotation, fullText);
      } else if (annotation.type === 'file_search') {
        return this.processFileSearch(annotation, fullText);
      }

      return null;
    } catch (error) {
      this.logger.warn(`Failed to process annotation: ${error.message}`);
      return null;
    }
  }

  /**
   * Process file citation annotation
   */
  private async processFileCitation(
    annotation: any,
    fullText: string,
  ): Promise<FileSearchResult> {
    const fileId = annotation.file_citation?.file_id;
    const documentInfo = await this.getDocumentInfo(fileId);

    return {
      id: fileId || `citation_${Date.now()}`,
      type: 'file_citation',
      filename: documentInfo?.filename,
      documentId: documentInfo?.id,
      title: documentInfo?.title || documentInfo?.filename,
      citation: annotation.text || '',
      snippet: this.extractSnippetAroundCitation(
        fullText,
        annotation.start_index,
        annotation.end_index,
      ),
      pageNumber: this.extractPageNumber(annotation.text),
      confidence: this.calculateConfidence(annotation),
      relevanceScore: this.calculateRelevanceScore(annotation, documentInfo),
      isClickable: !!documentInfo?.id,
      metadata: documentInfo
        ? {
            documentType: documentInfo.documentType,
            uploadDate: documentInfo.createdAt?.toISOString(),
            fileSize: documentInfo.size,
            mimeType: documentInfo.mimeType,
          }
        : undefined,
    };
  }

  /**
   * Process file search annotation
   */
  private async processFileSearch(
    annotation: any,
    fullText: string,
  ): Promise<FileSearchResult> {
    return {
      id: `search_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      type: 'file_search',
      snippet: this.extractSnippetAroundCitation(
        fullText,
        annotation.start_index,
        annotation.end_index,
      ),
      confidence: this.calculateConfidence(annotation),
      relevanceScore: 0.7, // Default relevance for search results
      isClickable: false,
    };
  }

  /**
   * Get document information from database using OpenAI file ID
   */
  private async getDocumentInfo(openaiFileId: string): Promise<any> {
    if (!openaiFileId) return null;

    try {
      const document = await this.prisma.document.findFirst({
        where: { openaiFileId },
        select: {
          id: true,
          filename: true,
          title: true,
          documentType: true,
          size: true,
          mimeType: true,
          createdAt: true,
          pageCount: true,
          caseId: true,
          case: {
            select: {
              caseNumber: true,
              title: true,
            },
          },
        },
      });

      return document;
    } catch (error) {
      this.logger.warn(
        `Failed to get document info for file ${openaiFileId}: ${error.message}`,
      );
      return null;
    }
  }

  /**
   * Extract snippet around citation with better context
   */
  private extractSnippetAroundCitation(
    fullText: string,
    startIndex: number,
    endIndex: number,
    contextLength: number = 150,
  ): string {
    if (!fullText || startIndex === undefined || endIndex === undefined) {
      return '';
    }

    const beforeStart = Math.max(0, startIndex - contextLength);
    const afterEnd = Math.min(fullText.length, endIndex + contextLength);

    let snippet = fullText.substring(beforeStart, afterEnd);

    // Clean up the snippet
    snippet = snippet.replace(/\s+/g, ' ').trim();

    // Add ellipsis if truncated
    if (beforeStart > 0) snippet = '...' + snippet;
    if (afterEnd < fullText.length) snippet = snippet + '...';

    return snippet;
  }

  /**
   * Extract page number from citation text
   */
  private extractPageNumber(citationText: string): number | undefined {
    if (!citationText) return undefined;

    // Common patterns for page numbers
    const patterns = [
      /page\s+(\d+)/i,
      /p\.?\s*(\d+)/i,
      /\[page\s+(\d+)\]/i,
      /\(page\s+(\d+)\)/i,
    ];

    for (const pattern of patterns) {
      const match = citationText.match(pattern);
      if (match && match[1]) {
        return parseInt(match[1], 10);
      }
    }

    return undefined;
  }

  /**
   * Calculate confidence score for annotation
   */
  private calculateConfidence(annotation: any): number {
    // Base confidence
    let confidence = 0.8;

    // Adjust based on annotation properties
    if (annotation.type === 'file_citation') {
      confidence += 0.15; // Citations are generally more reliable
    }

    if (annotation.text && annotation.text.length > 10) {
      confidence += 0.05; // Longer citations might be more specific
    }

    return Math.min(confidence, 1.0);
  }

  /**
   * Calculate relevance score based on document metadata
   */
  private calculateRelevanceScore(annotation: any, documentInfo: any): number {
    let score = 0.5; // Base score

    if (!documentInfo) return score;

    // Boost score for legal document types
    const legalDocTypes = [
      'PLAINT',
      'STATEMENT_OF_DEFENCE',
      'AFFIDAVIT',
      'RULING',
      'JUDGMENT',
    ];
    if (legalDocTypes.includes(documentInfo.documentType)) {
      score += 0.2;
    }

    // Boost for recent documents
    if (documentInfo.createdAt) {
      const daysSinceCreation =
        (Date.now() - new Date(documentInfo.createdAt).getTime()) /
        (1000 * 60 * 60 * 24);
      if (daysSinceCreation < 30) score += 0.1;
      if (daysSinceCreation < 7) score += 0.1;
    }

    // Boost for documents with multiple pages (more comprehensive)
    if (documentInfo.pageCount && documentInfo.pageCount > 1) {
      score += 0.05;
    }

    return Math.min(score, 1.0);
  }

  /**
   * Rank and deduplicate sources
   */
  private async rankAndDeduplicateSources(
    sources: FileSearchResult[],
  ): Promise<FileSearchResult[]> {
    // Remove duplicates based on file ID
    const seen = new Set<string>();
    const uniqueSources = sources.filter((source) => {
      const key = source.documentId || source.id;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    // Sort by relevance score, then confidence
    uniqueSources.sort((a, b) => {
      const scoreA = (a.relevanceScore || 0) * (a.confidence || 0);
      const scoreB = (b.relevanceScore || 0) * (b.confidence || 0);
      return scoreB - scoreA;
    });

    // Limit to top 10 results
    return uniqueSources.slice(0, 10);
  }

  /**
   * Analyze search results and provide ranking information
   */
  async analyzeSearchResults(
    sources: FileSearchResult[],
    caseId: string,
  ): Promise<SearchRanking> {
    const totalResults = sources.length;
    const hasRelevantDocuments = sources.some(
      (s) => (s.relevanceScore || 0) > 0.7,
    );
    const averageConfidence =
      sources.reduce((sum, s) => sum + (s.confidence || 0), 0) /
      Math.max(totalResults, 1);

    // Get top 5 most relevant sources
    const topSources = sources
      .filter((s) => (s.relevanceScore || 0) > 0.5)
      .slice(0, 5);

    let noResultsReason: string | undefined;
    let searchSuggestions: string[] | undefined;

    if (totalResults === 0) {
      noResultsReason = 'No relevant documents found for this query';
      searchSuggestions = await this.generateSearchSuggestions(caseId);
    } else if (!hasRelevantDocuments) {
      noResultsReason =
        'Documents found but may not be directly relevant to your query';
    }

    return {
      totalResults,
      hasRelevantDocuments,
      averageConfidence,
      topSources,
      noResultsReason,
      searchSuggestions,
    };
  }

  /**
   * Generate search suggestions when no results found
   */
  private async generateSearchSuggestions(caseId: string): Promise<string[]> {
    try {
      // Get case information to generate suggestions
      const caseInfo = await this.prisma.case.findUnique({
        where: { id: caseId },
        select: {
          type: true,
          status: true,
          legalIssues: true,
          documents: {
            select: { documentType: true },
            take: 5,
          },
        },
      });

      if (!caseInfo) return [];

      const suggestions: string[] = [];

      // Basic suggestions based on case type
      switch (caseInfo.type) {
        case 'CIVIL':
          suggestions.push(
            'Try asking about the cause of action',
            'Look for information about relief sought',
            'Search for procedural compliance issues',
          );
          break;
        case 'CRIMINAL':
          suggestions.push(
            'Ask about the charges filed',
            'Look for evidence presented',
            'Search for constitutional rights issues',
          );
          break;
        case 'COMMERCIAL':
          suggestions.push(
            'Try asking about contractual obligations',
            'Look for breach of contract issues',
            'Search for commercial law principles',
          );
          break;
      }

      // Add document-type specific suggestions
      const docTypes = caseInfo.documents.map((d) => d.documentType);
      if (docTypes.includes('AFFIDAVIT')) {
        suggestions.push('Ask about facts stated in affidavits');
      }
      if (docTypes.includes('WITNESS_STATEMENT')) {
        suggestions.push('Look for witness testimony details');
      }

      return suggestions.slice(0, 5);
    } catch (error) {
      this.logger.warn(
        `Failed to generate search suggestions: ${error.message}`,
      );
      return [];
    }
  }

  /**
   * Format sources for frontend display
   */
  formatSourcesForFrontend(sources: FileSearchResult[]): any[] {
    return sources.map((source) => ({
      id: source.id,
      type: source.type,
      title: source.title || source.filename || 'Untitled Document',
      filename: source.filename,
      snippet: source.snippet,
      pageNumber: source.pageNumber,
      confidence: Math.round((source.confidence || 0) * 100),
      relevanceScore: Math.round((source.relevanceScore || 0) * 100),
      isClickable: source.isClickable,
      documentId: source.documentId,
      metadata: source.metadata,
      displayText: this.generateDisplayText(source),
    }));
  }

  /**
   * Generate user-friendly display text for source
   */
  private generateDisplayText(source: FileSearchResult): string {
    const parts: string[] = [];

    if (source.title || source.filename) {
      parts.push(source.title || source.filename || '');
    }

    if (source.pageNumber) {
      parts.push(`Page ${source.pageNumber}`);
    }

    if (source.confidence && source.confidence > 0.8) {
      parts.push('High Confidence');
    }

    return parts.join(' • ');
  }
}
