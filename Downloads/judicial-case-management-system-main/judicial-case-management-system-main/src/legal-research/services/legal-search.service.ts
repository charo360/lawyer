import { Injectable, Logger, Inject } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../database/prisma.service';
import OpenAI from 'openai';
import {
  SearchPrecedentsDto,
  SearchResult,
  PrecedentAnalysis,
  SessionType,
} from '../dto/legal-research.dto';
import { WINSTON_MODULE_PROVIDER } from 'nest-winston';
import { Logger as WinstonLogger } from 'winston';

@Injectable()
export class LegalSearchService {
  private readonly logger = new Logger(LegalSearchService.name);
  private readonly openai: OpenAI;

  constructor(
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
    @Inject(WINSTON_MODULE_PROVIDER)
    private readonly winstonLogger: WinstonLogger,
  ) {
    this.openai = new OpenAI({
      apiKey: this.configService.get<string>('OPENAI_API_KEY'),
    });
  }

  /**
   * Search for relevant Kenya Law cases using OpenAI web search
   */
  async searchPrecedents(
    dto: SearchPrecedentsDto,
    userId: string,
  ): Promise<PrecedentAnalysis> {
    const startTime = Date.now();

    // Create research session
    const session = await this.prisma.researchSession.create({
      data: {
        sessionType: SessionType.PRECEDENT_ANALYSIS,
        status: 'ACTIVE',
        searchQuery: dto.query,
        searchFilters: JSON.parse(JSON.stringify(dto)),
        searchStrategy: dto.strategy || 'HYBRID',
        caseId: dto.caseId || '',
        userId,
      },
    });

    try {
      // Enhance search query for Kenya Law
      const enhancedQuery = this.buildSearchQuery(dto);

      this.logger.log(`Searching Kenya Law with query: ${enhancedQuery}`);

      // Use OpenAI to search Kenya Law
      const searchResults = await this.performAISearch(
        enhancedQuery,
        dto.limit,
      );

      // Save results to database
      if (dto.caseId && searchResults.length > 0) {
        await this.saveLegalReferences(searchResults, dto.caseId, userId);
      }

      // Update session with results
      const processingTime = Date.now() - startTime;
      await this.prisma.researchSession.update({
        where: { id: session.id },
        data: {
          status: 'COMPLETED',
          searchResults: JSON.parse(JSON.stringify(searchResults)),
          resultsCount: searchResults.length,
          processingTime,
          completedAt: new Date(),
        },
      });

      return {
        caseId: dto.caseId || '',
        precedents: searchResults,
        totalFound: searchResults.length,
        searchStrategy: dto.strategy || 'HYBRID',
        processingTime,
        suggestedRefinements: this.generateRefinementSuggestions(
          dto,
          searchResults,
        ),
      };
    } catch (error) {
      // Update session with error
      await this.prisma.researchSession.update({
        where: { id: session.id },
        data: {
          status: 'FAILED',
          completedAt: new Date(),
        },
      });

      this.winstonLogger.error('Legal search failed', {
        error: error.message,
        sessionId: session.id,
        query: dto.query,
      });

      throw error;
    }
  }

  /**
   * Build enhanced search query for Kenya Law
   */
  private buildSearchQuery(dto: SearchPrecedentsDto): string {
    let query = `site:kenyalaw.org ${dto.query}`;

    // Add court filters
    if (dto.courts && dto.courts.length > 0) {
      const courtQuery = dto.courts.map((court) => `"${court}"`).join(' OR ');
      query += ` (${courtQuery})`;
    }

    // Add date range
    if (dto.fromDate) {
      query += ` after:${dto.fromDate}`;
    }
    if (dto.toDate) {
      query += ` before:${dto.toDate}`;
    }

    // Add case type filters
    if (dto.caseTypes && dto.caseTypes.length > 0) {
      const typeQuery = dto.caseTypes.join(' OR ');
      query += ` (${typeQuery})`;
    }

    return query;
  }

  /**
   * Perform AI-powered search using OpenAI
   */
  private async performAISearch(
    query: string,
    limit: number = 10,
  ): Promise<SearchResult[]> {
    try {
      const response = await this.openai.chat.completions.create({
        model: 'gpt-4-turbo-preview',
        messages: [
          {
            role: 'system',
            content: `You are a legal research assistant specializing in Kenyan law. 
            Search for relevant cases on Kenya Law (kenyalaw.org) and provide structured results.
            For each case found, extract:
            1. The exact citation text (e.g., "[2019] eKLR")
            2. The full Kenya Law URL
            3. The case name
            4. The court
            5. The date decided
            6. A brief summary (2-3 sentences)
            7. Key legal principles
            8. Relevance score (0-1) based on the search query
            
            Return results as a JSON array with these fields:
            citationText, kenyaLawUrl, caseName, court, decidedDate, summary, keyPrinciples, relevanceScore, matchedConcepts`,
          },
          {
            role: 'user',
            content: `Search for Kenya Law cases related to: ${query}
            
            Limit results to ${limit} most relevant cases.
            Focus on binding precedents from higher courts.
            Include the direct Kenya Law URL for each case.`,
          },
        ],
        temperature: 0.3,
        response_format: { type: 'json_object' },
      });

      const result = JSON.parse(response.choices[0].message.content || '{}');
      const cases = result.cases || result.results || [];

      // Validate and format results
      return cases.map((caseItem: any) => this.formatSearchResult(caseItem));
    } catch (error) {
      this.logger.error('OpenAI search failed', error);
      throw new Error(`Failed to search Kenya Law: ${error.message}`);
    }
  }

  /**
   * Format and validate search result
   */
  private formatSearchResult(rawResult: any): SearchResult {
    return {
      citationText: rawResult.citationText || 'Unknown Citation',
      kenyaLawUrl: this.validateKenyaLawUrl(rawResult.kenyaLawUrl) || '',
      caseName: rawResult.caseName || 'Unknown Case',
      court: rawResult.court || 'Unknown Court',
      decidedDate: rawResult.decidedDate
        ? new Date(rawResult.decidedDate)
        : undefined,
      summary: rawResult.summary || 'No summary available',
      relevanceScore: Math.min(1, Math.max(0, rawResult.relevanceScore || 0.5)),
      matchedConcepts: rawResult.matchedConcepts || [],
      keyPrinciples: rawResult.keyPrinciples || [],
    };
  }

  /**
   * Validate Kenya Law URL
   */
  private validateKenyaLawUrl(url: string): string | null {
    if (!url) return null;

    // Ensure URL is from kenyalaw.org
    if (!url.includes('kenyalaw.org')) {
      return null;
    }

    // Ensure it's a valid URL
    try {
      new URL(url);
      return url;
    } catch {
      // Try to construct valid URL
      if (url.startsWith('/')) {
        return `https://new.kenyalaw.org${url}`;
      }
      return null;
    }
  }

  /**
   * Save legal references to database
   */
  private async saveLegalReferences(
    results: SearchResult[],
    caseId: string,
    userId: string,
  ): Promise<void> {
    const references = results.map((result) => ({
      caseId,
      citationText: result.citationText,
      kenyaLawUrl: result.kenyaLawUrl,
      caseName: result.caseName,
      court: result.court,
      decidedDate: result.decidedDate,
      summary: result.summary,
      relevanceScore: result.relevanceScore,
      keyPrinciples: result.keyPrinciples,
      matchedConcepts: result.matchedConcepts,
      courtHierarchy: this.getCourtHierarchy(result.court),
      isBindingPrecedent: this.isBindingPrecedent(result.court),
      cacheExpiry: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30 days
      createdBy: userId,
    }));

    await this.prisma.legalReference.createMany({
      data: references,
      skipDuplicates: true,
    });
  }

  /**
   * Determine court hierarchy level
   */
  private getCourtHierarchy(court: string): number {
    const courtLower = court.toLowerCase();

    if (courtLower.includes('supreme')) return 1;
    if (courtLower.includes('appeal')) return 2;
    if (courtLower.includes('high')) return 3;
    if (courtLower.includes('magistrate')) return 4;

    return 5; // Other courts
  }

  /**
   * Determine if precedent is binding
   */
  private isBindingPrecedent(court: string): boolean {
    const courtLower = court.toLowerCase();
    return courtLower.includes('supreme') || courtLower.includes('appeal');
  }

  /**
   * Generate refinement suggestions based on results
   */
  private generateRefinementSuggestions(
    dto: SearchPrecedentsDto,
    results: SearchResult[],
  ): string[] {
    const suggestions: string[] = [];

    // If few results, suggest broader search
    if (results.length < 3) {
      suggestions.push('Try using more general legal terms');
      suggestions.push('Remove date restrictions for more results');
    }

    // If many results, suggest narrowing
    if (dto.limit && results.length >= dto.limit) {
      suggestions.push('Add specific court filters to narrow results');
      suggestions.push('Include specific legal sections or statutes');
    }

    // Suggest related concepts found in results
    const allConcepts = new Set<string>();
    results.forEach((r) =>
      r.matchedConcepts?.forEach((c) => allConcepts.add(c)),
    );

    if (allConcepts.size > 0) {
      const conceptList = Array.from(allConcepts).slice(0, 3).join(', ');
      suggestions.push(`Search for related concepts: ${conceptList}`);
    }

    return suggestions;
  }

  /**
   * Search for a specific citation
   */
  async searchCitation(
    citationText: string,
    caseId?: string,
  ): Promise<SearchResult | null> {
    // First check if we have it cached
    if (caseId) {
      const cached = await this.prisma.legalReference.findFirst({
        where: {
          caseId,
          citationText,
          cacheExpiry: { gt: new Date() },
        },
      });

      if (cached) {
        return {
          citationText: cached.citationText,
          kenyaLawUrl: cached.kenyaLawUrl,
          caseName: cached.caseName,
          court: cached.court,
          decidedDate: cached.decidedDate || undefined,
          summary: cached.summary || 'No summary available',
          relevanceScore: cached.relevanceScore || 0,
          matchedConcepts: cached.matchedConcepts as string[],
          keyPrinciples: cached.keyPrinciples as string[],
        };
      }
    }

    // Search using OpenAI
    const results = await this.performAISearch(
      `"${citationText}" site:kenyalaw.org`,
      1,
    );

    return results[0] || null;
  }
}
