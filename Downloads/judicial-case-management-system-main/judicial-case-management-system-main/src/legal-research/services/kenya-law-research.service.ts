import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../database/prisma.service';
import { HttpService } from '@nestjs/axios';
import OpenAI from 'openai';

export interface CaseDetails {
  id: string;
  title: string;
  type: string;
  caseNumber?: string;
  summary?: string;
  description?: string;
  facts?: string;
  legalIssues?: string[];
  parties?: any;
  claimAmount?: number;
}

export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
  domain: string;
}

export interface AnalyzedCase {
  citation: string;
  caseName: string;
  court: string;
  year?: number;
  url: string;
  summary: string;
  keyPrinciples: string[];
  relevanceScore: number;
  matchedConcepts: string[];
  whyRelevant: string;
}

export interface ResearchResults {
  caseId: string;
  status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'FAILED';
  totalSearched: number;
  relevantCasesFound: number;
  cases: AnalyzedCase[];
  searchQueries: string[];
  error?: string;
  completedAt?: Date;
}

@Injectable()
export class KenyaLawResearchService {
  private readonly logger = new Logger(KenyaLawResearchService.name);
  private readonly openai: OpenAI;

  constructor(
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
    private readonly httpService: HttpService,
  ) {
    this.openai = new OpenAI({
      apiKey: this.configService.get<string>('OPENAI_API_KEY'),
    });
  }

  /**
   * Main method to perform auto-research for a case
   */
  async performAutoResearch(caseId: string): Promise<ResearchResults> {
    try {
      this.logger.log(`Starting auto-research for case: ${caseId}`);

      // Update case research status to IN_PROGRESS
      await this.updateResearchStatus(caseId, 'IN_PROGRESS');

      // Get case details
      const caseDetails = await this.getCaseDetails(caseId);

      // Generate intelligent search queries using OpenAI
      const searchQueries = await this.generateSearchQueries(caseDetails);
      this.logger.log(
        `Generated ${searchQueries.length} search queries for case ${caseId}`,
      );

      // Search Kenya Law using web search
      const searchResults: SearchResult[] = [];

      for (const query of searchQueries.slice(0, 3)) {
        // Limit to 3 queries
        try {
          const results = await this.searchKenyaLaw(query, 5); // 5 results per query
          searchResults.push(...results);

          // Small delay to be respectful to Kenya Law
          await new Promise((resolve) => setTimeout(resolve, 1000));
        } catch (error) {
          this.logger.warn(`Search failed for query: ${query}`, error);
        }
      }

      this.logger.log(`Found ${searchResults.length} total search results`);

      // Remove duplicates based on URL
      const uniqueResults = this.removeDuplicates(searchResults);

      // Analyze results using OpenAI to determine relevance
      const analyzedCases = await this.analyzeSearchResults(
        caseDetails,
        uniqueResults,
      );

      // Store the top 5 most relevant cases
      const topCases = analyzedCases
        .sort((a, b) => b.relevanceScore - a.relevanceScore)
        .slice(0, 5);

      if (topCases.length > 0) {
        await this.storeLegalReferences(caseId, topCases);
      }

      // Update case research status to COMPLETED
      await this.updateResearchStatus(caseId, 'COMPLETED');

      const results: ResearchResults = {
        caseId,
        status: 'COMPLETED',
        totalSearched: searchResults.length,
        relevantCasesFound: topCases.length,
        cases: topCases,
        searchQueries,
        completedAt: new Date(),
      };

      this.logger.log(
        `Auto-research completed for case ${caseId}: ${topCases.length} relevant cases found`,
      );
      return results;
    } catch (error) {
      this.logger.error(`Auto-research failed for case ${caseId}:`, error);

      await this.updateResearchStatus(caseId, 'FAILED', error.message);

      return {
        caseId,
        status: 'FAILED',
        totalSearched: 0,
        relevantCasesFound: 0,
        cases: [],
        searchQueries: [],
        error: error.message,
      };
    }
  }

  /**
   * Generate intelligent search queries based on case details
   */
  async generateSearchQueries(caseDetails: CaseDetails): Promise<string[]> {
    try {
      const response = await this.openai.chat.completions.create({
        model: 'gpt-4-turbo-preview',
        messages: [
          {
            role: 'system',
            content: `You are a legal research expert specializing in Kenyan law. 
            Generate 3-5 specific and targeted search queries for finding similar cases on Kenya Law (kenyalaw.org).
            
            Focus on:
            1. Key legal concepts and issues
            2. Case type and jurisdiction
            3. Relevant statutes or constitutional articles
            4. Specific legal principles involved
            
            Return ONLY a JSON array of strings, no additional text.
            Make queries specific enough to find relevant precedents but broad enough to get results.
            
            Examples of good queries:
            - "land dispute adverse possession 12 years eKLR"
            - "constitutional petition article 27 discrimination"
            - "contract breach employment termination"`,
          },
          {
            role: 'user',
            content: `Generate search queries for this Kenyan legal case:

Case Type: ${caseDetails.type}
Title: ${caseDetails.title}
${caseDetails.summary ? `Summary: ${caseDetails.summary}` : ''}
${caseDetails.legalIssues?.length ? `Legal Issues: ${caseDetails.legalIssues.join(', ')}` : ''}
${caseDetails.facts ? `Facts: ${caseDetails.facts.substring(0, 500)}` : ''}`,
          },
        ],
        temperature: 0.3,
        response_format: { type: 'json_object' },
      });

      const result = JSON.parse(response.choices[0].message.content || '{}');
      const queries = result.queries || result.searchQueries || [];

      // Fallback if OpenAI doesn't return proper format
      if (!Array.isArray(queries) || queries.length === 0) {
        return this.generateFallbackQueries(caseDetails);
      }

      return queries.slice(0, 5); // Limit to 5 queries max
    } catch (error) {
      this.logger.error(
        'Failed to generate search queries with OpenAI:',
        error,
      );
      return this.generateFallbackQueries(caseDetails);
    }
  }

  /**
   * Generate fallback queries if OpenAI fails
   */
  private generateFallbackQueries(caseDetails: CaseDetails): string[] {
    const queries: string[] = [];

    // Basic query from case type
    if (caseDetails.type) {
      queries.push(
        `${caseDetails.type.toLowerCase().replace('_', ' ')} Kenya eKLR`,
      );
    }

    // Add legal issues if available
    if (caseDetails.legalIssues?.length) {
      const topIssues = caseDetails.legalIssues.slice(0, 2).join(' ');
      queries.push(`${topIssues} Kenya law`);
    }

    // Add summary/facts if available
    if (caseDetails.summary) {
      queries.push(`${caseDetails.summary.substring(0, 100)} Kenya court`);
    }

    // Generic fallback
    if (queries.length === 0) {
      queries.push(`${caseDetails.type || 'civil'} case Kenya law`);
    }

    return queries;
  }

  /**
   * Search Kenya Law using web search
   * NOTE: This method will be implemented in the background job processor
   * where we have access to the WebSearch tool
   */
  async searchKenyaLaw(query: string, _limit = 5): Promise<SearchResult[]> {
    // This is a placeholder - actual web search will be implemented
    // in the background job processor using WebSearch tool
    this.logger.warn(`Web search placeholder called for query: ${query}`);

    // For now, return empty results - this will be replaced with actual
    // web search functionality in the background processor
    return [];
  }

  /**
   * Analyze search results using OpenAI to determine relevance
   */
  async analyzeSearchResults(
    caseDetails: CaseDetails,
    searchResults: SearchResult[],
  ): Promise<AnalyzedCase[]> {
    if (searchResults.length === 0) {
      return [];
    }

    try {
      const caseContext = this.buildCaseContext(caseDetails);

      const response = await this.openai.chat.completions.create({
        model: 'gpt-4-turbo-preview',
        messages: [
          {
            role: 'system',
            content: `You are a Kenyan legal expert analyzing case precedents for relevance.
            
            Analyze each search result and determine its relevance to the current case.
            For each relevant case (relevance score > 0.6), extract:
            1. Case citation (look for patterns like "[YYYY] eKLR", "Civil Appeal No. X of YYYY")
            2. Case name (parties involved)  
            3. Court that decided the case
            4. Year decided
            5. Brief summary (2-3 sentences about the case)
            6. Key legal principles established
            7. Relevance score (0-1 based on similarity to current case)
            8. Matched concepts (legal issues that overlap)
            9. Why it's relevant (brief explanation)
            
            Only include cases with relevance score > 0.6.
            Return as JSON array with these exact field names:
            citation, caseName, court, year, url, summary, keyPrinciples, relevanceScore, matchedConcepts, whyRelevant`,
          },
          {
            role: 'user',
            content: `Current Case Context:
${caseContext}

Search Results to Analyze:
${JSON.stringify(searchResults, null, 2)}

Analyze each result for relevance to the current case. Focus on legal similarity, not just keyword matches.`,
          },
        ],
        temperature: 0.2,
        response_format: { type: 'json_object' },
      });

      const result = JSON.parse(response.choices[0].message.content || '{}');
      const cases = result.cases || result.analyzedCases || [];

      return cases
        .filter((c: any) => c.relevanceScore > 0.6)
        .map((c: any) => ({
          citation: c.citation || 'Unknown Citation',
          caseName: c.caseName || 'Unknown Case',
          court: c.court || 'Unknown Court',
          year: c.year || undefined,
          url:
            c.url ||
            searchResults.find((r) => r.title.includes(c.caseName))?.url ||
            '',
          summary: c.summary || 'No summary available',
          keyPrinciples: Array.isArray(c.keyPrinciples) ? c.keyPrinciples : [],
          relevanceScore: Math.min(1, Math.max(0, c.relevanceScore || 0.6)),
          matchedConcepts: Array.isArray(c.matchedConcepts)
            ? c.matchedConcepts
            : [],
          whyRelevant: c.whyRelevant || 'Similar legal issues',
        }));
    } catch (error) {
      this.logger.error('Failed to analyze search results:', error);
      return [];
    }
  }

  /**
   * Build case context for AI analysis
   */
  private buildCaseContext(caseDetails: CaseDetails): string {
    const parts: string[] = [];

    parts.push(`Case Type: ${caseDetails.type}`);
    parts.push(`Title: ${caseDetails.title}`);

    if (caseDetails.summary) {
      parts.push(`Summary: ${caseDetails.summary}`);
    }

    if (caseDetails.legalIssues?.length) {
      parts.push(`Legal Issues: ${caseDetails.legalIssues.join(', ')}`);
    }

    if (caseDetails.facts) {
      parts.push(`Facts: ${caseDetails.facts.substring(0, 1000)}`);
    }

    return parts.join('\n');
  }

  /**
   * Remove duplicate search results based on URL
   */
  private removeDuplicates(results: SearchResult[]): SearchResult[] {
    const seen = new Set<string>();
    return results.filter((result) => {
      if (seen.has(result.url)) {
        return false;
      }
      seen.add(result.url);
      return true;
    });
  }

  /**
   * Store legal references in the database
   */
  private async storeLegalReferences(
    caseId: string,
    cases: AnalyzedCase[],
  ): Promise<void> {
    try {
      const references = cases.map((c) => ({
        caseId,
        citationText: c.citation,
        kenyaLawUrl: c.url,
        caseName: c.caseName,
        court: c.court,
        decidedDate: c.year ? new Date(c.year, 0, 1) : null,
        summary: c.summary,
        keyPrinciples: c.keyPrinciples,
        relevanceScore: c.relevanceScore,
        matchedConcepts: c.matchedConcepts,
        courtHierarchy: this.getCourtHierarchy(c.court),
        isBindingPrecedent: this.isBindingPrecedent(c.court),
        autoGenerated: true, // Mark as auto-generated
        cacheExpiry: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30 days
      }));

      await this.prisma.legalReference.createMany({
        data: references,
        skipDuplicates: true,
      });

      this.logger.log(
        `Stored ${references.length} legal references for case ${caseId}`,
      );
    } catch (error) {
      this.logger.error(
        `Failed to store legal references for case ${caseId}:`,
        error,
      );
      throw error;
    }
  }

  /**
   * Get case details from database
   */
  private async getCaseDetails(caseId: string): Promise<CaseDetails> {
    const caseData = await this.prisma.case.findUnique({
      where: { id: caseId },
      select: {
        id: true,
        title: true,
        type: true,
        caseNumber: true,
        summary: true,
        description: true,
        facts: true,
        legalIssues: true,
        parties: true,
        claimAmount: true,
      },
    });

    if (!caseData) {
      throw new Error(`Case not found: ${caseId}`);
    }

    // Convert Prisma types to interface types
    return {
      id: caseData.id,
      title: caseData.title,
      type: caseData.type,
      caseNumber: caseData.caseNumber || undefined,
      summary: caseData.summary || undefined,
      description: caseData.description || undefined,
      facts: caseData.facts || undefined,
      legalIssues: Array.isArray(caseData.legalIssues)
        ? (caseData.legalIssues as string[])
        : undefined,
      parties: caseData.parties || undefined,
      claimAmount: caseData.claimAmount
        ? Number(caseData.claimAmount)
        : undefined,
    };
  }

  /**
   * Update case research status
   */
  private async updateResearchStatus(
    caseId: string,
    status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'FAILED',
    error?: string,
  ): Promise<void> {
    const updateData: any = {
      autoResearchStatus: status,
    };

    if (status === 'IN_PROGRESS') {
      updateData.autoResearchStartedAt = new Date();
    } else if (status === 'COMPLETED') {
      updateData.autoResearchCompletedAt = new Date();
    } else if (status === 'FAILED') {
      updateData.autoResearchError = error;
    }

    await this.prisma.case.update({
      where: { id: caseId },
      data: updateData,
    });
  }

  /**
   * Get court hierarchy level (lower number = higher court)
   */
  private getCourtHierarchy(court: string): number {
    const courtLower = court.toLowerCase();

    if (courtLower.includes('supreme')) return 1;
    if (courtLower.includes('appeal')) return 2;
    if (courtLower.includes('high')) return 3;
    if (courtLower.includes('magistrate')) return 4;
    if (courtLower.includes('tribunal')) return 5;

    return 6; // Unknown courts
  }

  /**
   * Check if precedent is binding
   */
  private isBindingPrecedent(court: string): boolean {
    const courtLower = court.toLowerCase();
    return courtLower.includes('supreme') || courtLower.includes('appeal');
  }
}
