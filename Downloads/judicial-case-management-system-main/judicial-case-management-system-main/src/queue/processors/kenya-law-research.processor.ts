import { Process, Processor } from '@nestjs/bull';
import { Job } from 'bull';
import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import {
  CaseDetails,
  SearchResult,
  AnalyzedCase,
} from '../../legal-research/services/kenya-law-research.service';
import { ConfigService } from '@nestjs/config';
import OpenAI from 'openai';

export interface KenyaLawResearchJobData {
  caseId: string;
  priority?: number;
  retryCount?: number;
}

@Injectable()
@Processor('kenya-law-research')
export class KenyaLawResearchProcessor {
  private readonly logger = new Logger(KenyaLawResearchProcessor.name);
  private readonly openai: OpenAI;

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
  ) {
    this.openai = new OpenAI({
      apiKey: this.configService.get<string>('OPENAI_API_KEY'),
    });
  }

  @Process('research-case')
  async processKenyaLawResearch(job: Job<KenyaLawResearchJobData>) {
    const { caseId, retryCount = 0 } = job.data;

    this.logger.log(
      `Starting Kenya Law auto-research for case: ${caseId} (attempt ${retryCount + 1})`,
    );

    try {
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
      const allSearchResults: SearchResult[] = [];

      for (let i = 0; i < Math.min(searchQueries.length, 3); i++) {
        const query = searchQueries[i];
        try {
          // Update job progress
          await job.progress(Math.round(((i + 1) / 3) * 50)); // First 50% for searches

          const results = await this.searchKenyaLawWithWebSearch(query, 5);
          allSearchResults.push(...results);

          this.logger.log(
            `Query "${query}" returned ${results.length} results`,
          );

          // Small delay to be respectful to Kenya Law
          await new Promise((resolve) => setTimeout(resolve, 2000));
        } catch (error) {
          this.logger.warn(`Search failed for query: ${query}`, error);
        }
      }

      this.logger.log(`Found ${allSearchResults.length} total search results`);

      // Remove duplicates based on URL
      const uniqueResults = this.removeDuplicates(allSearchResults);

      // Update job progress
      await job.progress(60); // 60% complete

      // Analyze results using OpenAI to determine relevance
      const analyzedCases = await this.analyzeSearchResults(
        caseDetails,
        uniqueResults,
      );

      // Update job progress
      await job.progress(80); // 80% complete

      // Store the top 5 most relevant cases
      const topCases = analyzedCases
        .sort((a, b) => b.relevanceScore - a.relevanceScore)
        .slice(0, 5);

      if (topCases.length > 0) {
        await this.storeLegalReferences(caseId, topCases);
      }

      // Update case research status to COMPLETED
      await this.updateResearchStatus(caseId, 'COMPLETED');

      // Complete the job
      await job.progress(100);

      this.logger.log(
        `Kenya Law auto-research completed for case ${caseId}: ${topCases.length} relevant cases found`,
      );

      return {
        success: true,
        caseId,
        casesFound: topCases.length,
        searchQueries: searchQueries.slice(0, 3),
      };
    } catch (error) {
      this.logger.error(
        `Kenya Law auto-research failed for case ${caseId}:`,
        error,
      );

      // Update case research status to FAILED
      await this.updateResearchStatus(caseId, 'FAILED', error.message);

      // Retry logic - retry up to 2 times with exponential backoff
      if (retryCount < 2) {
        const delay = Math.pow(2, retryCount) * 30000; // 30s, 60s delays
        this.logger.log(`Scheduling retry for case ${caseId} in ${delay}ms`);

        // Schedule retry job
        await job.queue.add(
          'research-case',
          { ...job.data, retryCount: retryCount + 1 },
          { delay },
        );

        return { success: false, willRetry: true, nextRetryIn: delay };
      }

      throw error;
    }
  }

  /**
   * Search Kenya Law using OpenAI's web search via responses API
   */
  private async searchKenyaLawWithWebSearch(
    query: string,
    limit = 5,
  ): Promise<SearchResult[]> {
    try {
      this.logger.log(`Searching Kenya Law with OpenAI web search: ${query}`);

      // Use OpenAI's responses API with web search tool
      const searchInstruction = `Search for relevant cases from the Kenyan case law database website - https://new.kenyalaw.org that are about: ${query}

      Requirements:
      - Find actual cases that exist on new.kenyalaw.org
      - Return the case name, citation, court, year, and direct link to the case
      - Provide a brief summary of each case's key legal issues
      - Only return cases you are 100% confident exist on that website
      - Limit to ${limit} most relevant cases

      Format your response as JSON with this structure:
      {
        "cases": [
          {
            "title": "Case name with citation",
            "url": "https://new.kenyalaw.org/akn/ke/judgment/...",
            "snippet": "Brief summary of the case and its legal significance",
            "court": "Court name",
            "year": "Year decided"
          }
        ]
      }`;

      const response = await this.performOpenAIWebSearch(searchInstruction);

      this.logger.log(`Found ${response.length} Kenya Law results`);
      return response;
    } catch (error) {
      this.logger.error(`OpenAI web search failed for query: ${query}`, error);
      return [];
    }
  }

  /**
   * Perform OpenAI web search using responses API
   */
  private async performOpenAIWebSearch(
    instruction: string,
  ): Promise<SearchResult[]> {
    try {
      const apiKey = this.configService.get<string>('OPENAI_API_KEY');

      if (!apiKey) {
        this.logger.error('OPENAI_API_KEY not configured');
        return [];
      }

      // Call OpenAI's responses API with web search
      const response = await fetch('https://api.openai.com/v1/responses', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: 'gpt-4o',
          tools: [
            {
              type: 'web_search',
            },
          ],
          input: instruction,
          temperature: 0.1,
        }),
      });

      if (!response.ok) {
        throw new Error(
          `OpenAI API error: ${response.status} ${response.statusText}`,
        );
      }

      const result = await response.json();

      // Extract the final message content
      const messageOutput = result.output?.find(
        (item: any) => item.type === 'message',
      );
      if (!messageOutput?.content?.[0]?.text) {
        this.logger.warn('No message content found in OpenAI response');
        return [];
      }

      const messageText = messageOutput.content[0].text;

      // Try to parse JSON from the response
      const jsonMatch =
        messageText.match(/```json\n(.*?)\n```/s) ||
        messageText.match(/\{[\s\S]*\}/);

      if (jsonMatch) {
        const jsonStr = jsonMatch[1] || jsonMatch[0];
        const parsedData = JSON.parse(jsonStr);
        const cases = parsedData.cases || [];

        return cases.map((caseItem: any) => ({
          title: caseItem.title || 'Unknown Case',
          url: caseItem.url || '',
          snippet: caseItem.snippet || 'No summary available',
          domain: 'new.kenyalaw.org',
        }));
      }

      // If no JSON found, try to extract URL citations from annotations
      const annotations = messageOutput.content[0].annotations || [];
      const urlCitations = annotations.filter(
        (ann: any) => ann.type === 'url_citation',
      );

      if (urlCitations.length > 0) {
        return urlCitations.map((citation: any) => ({
          title: citation.title?.replace(/\n/g, ' ').trim() || 'Kenya Law Case',
          url: citation.url || '',
          snippet: 'Case found via OpenAI web search',
          domain: 'new.kenyalaw.org',
        }));
      }

      this.logger.warn('Could not parse structured data from OpenAI response');
      return [];
    } catch (error) {
      this.logger.error('OpenAI responses API call failed:', error);
      return [];
    }
  }

  /**
   * Generate intelligent search queries using OpenAI
   */
  private async generateSearchQueries(
    caseDetails: CaseDetails,
  ): Promise<string[]> {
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
            
            Return ONLY a JSON object with a "queries" array of strings.
            Make queries specific enough to find relevant precedents but broad enough to get results.
            
            Examples of good queries:
            - "land dispute adverse possession 12 years eKLR"
            - "constitutional petition article 27 discrimination"
            - "contract breach employment termination"
            - "succession intestate administration"`,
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
      const queries = result.queries || [];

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
   * Analyze search results using OpenAI
   */
  private async analyzeSearchResults(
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
            Return as JSON object with "cases" array containing these exact field names:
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
      const cases = result.cases || [];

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
   * Remove duplicate search results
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
   * Store legal references in database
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
   * Get court hierarchy level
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
