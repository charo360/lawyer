import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../database/prisma.service';
import OpenAI from 'openai';
import {
  AnalyzeRelevanceDto,
  LegalReferenceResponse,
} from '../dto/legal-research.dto';
import { LegalReference } from '@prisma/client';

@Injectable()
export class PrecedentAnalyzerService {
  private readonly logger = new Logger(PrecedentAnalyzerService.name);
  private readonly openai: OpenAI;

  constructor(
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    this.openai = new OpenAI({
      apiKey: this.configService.get<string>('OPENAI_API_KEY'),
    });
  }

  /**
   * Analyze relevance of a precedent to current case
   */
  async analyzeRelevance(
    dto: AnalyzeRelevanceDto,
    userId: string,
  ): Promise<LegalReferenceResponse> {
    // Get case details
    const currentCase = await this.prisma.case.findUnique({
      where: { id: dto.caseId },
      include: {
        documents: {
          select: {
            summary: true,
            legalIssues: true,
            extractedText: true,
          },
          take: 5,
        },
      },
    });

    if (!currentCase) {
      throw new NotFoundException(`Case ${dto.caseId} not found`);
    }

    // Check if we already have this reference
    let reference = await this.prisma.legalReference.findFirst({
      where: {
        caseId: dto.caseId,
        citationText: dto.citationText,
      },
    });

    if (!reference) {
      // Create new reference with AI analysis
      const analysis = await this.performAIAnalysis(
        currentCase,
        dto.citationText,
        dto.kenyaLawUrl,
        dto.context,
      );

      reference = await this.prisma.legalReference.create({
        data: {
          caseId: dto.caseId,
          citationText: dto.citationText,
          kenyaLawUrl: dto.kenyaLawUrl,
          caseName: analysis.caseName,
          court: analysis.court,
          decidedDate: analysis.decidedDate,
          summary: analysis.summary,
          keyPrinciples: analysis.keyPrinciples,
          relevanceScore: analysis.relevanceScore,
          matchedConcepts: analysis.matchedConcepts,
          courtHierarchy: this.getCourtHierarchy(analysis.court),
          isBindingPrecedent: this.isBindingPrecedent(analysis.court),
          cacheExpiry: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
          createdBy: userId,
        },
      });
    } else if (reference.relevanceScore === null) {
      // Update with relevance analysis if not already analyzed
      const analysis = await this.performAIAnalysis(
        currentCase,
        dto.citationText,
        dto.kenyaLawUrl,
        dto.context,
      );

      reference = await this.prisma.legalReference.update({
        where: { id: reference.id },
        data: {
          relevanceScore: analysis.relevanceScore,
          matchedConcepts: analysis.matchedConcepts,
          keyPrinciples: analysis.keyPrinciples,
          summary: analysis.summary || reference.summary,
        },
      });
    }

    return this.formatLegalReference(reference);
  }

  /**
   * Get precedents for a case
   */
  async getCasePrecedents(caseId: string): Promise<LegalReferenceResponse[]> {
    const references = await this.prisma.legalReference.findMany({
      where: { caseId },
      orderBy: [
        { relevanceScore: 'desc' },
        { courtHierarchy: 'asc' },
        { decidedDate: 'desc' },
      ],
    });

    return references.map((ref) => this.formatLegalReference(ref));
  }

  /**
   * Find similar cases based on legal issues
   */
  async findSimilarCases(
    caseId: string,
    limit: number = 10,
  ): Promise<LegalReferenceResponse[]> {
    const currentCase = await this.prisma.case.findUnique({
      where: { id: caseId },
      select: {
        type: true,
        legalIssues: true,
        summary: true,
        description: true,
      },
    });

    if (!currentCase) {
      throw new NotFoundException(`Case ${caseId} not found`);
    }

    // Build search query from case details
    const searchQuery = this.buildSearchQueryFromCase(currentCase);

    // Use AI to find similar cases
    const similarCases = await this.searchSimilarCases(
      searchQuery,
      currentCase,
      limit,
    );

    // Save and return results
    if (similarCases.length > 0) {
      await this.saveSimilarCases(similarCases, caseId);
    }

    return similarCases;
  }

  /**
   * Perform AI analysis of precedent relevance
   */
  private async performAIAnalysis(
    currentCase: any,
    citationText: string,
    kenyaLawUrl: string,
    context?: string,
  ): Promise<any> {
    try {
      const caseContext = this.extractCaseContext(currentCase);

      const response = await this.openai.chat.completions.create({
        model: 'gpt-4-turbo-preview',
        messages: [
          {
            role: 'system',
            content: `You are a legal analyst specializing in Kenyan law.
            Analyze the relevance of a cited precedent to the current case.
            
            Consider:
            1. Legal principles alignment
            2. Factual similarities
            3. Court hierarchy (binding vs persuasive)
            4. Jurisdictional relevance
            5. Temporal relevance (how recent)
            
            Return a JSON object with:
            - caseName: string
            - court: string
            - decidedDate: string (ISO format)
            - summary: string (2-3 sentences)
            - keyPrinciples: array of legal principles
            - relevanceScore: number (0-1)
            - matchedConcepts: array of matching legal concepts
            - analysisReason: brief explanation of relevance`,
          },
          {
            role: 'user',
            content: `Analyze this precedent's relevance to the current case:
            
            CURRENT CASE:
            ${caseContext}
            
            CITED PRECEDENT:
            Citation: ${citationText}
            URL: ${kenyaLawUrl}
            ${context ? `Context: ${context}` : ''}
            
            Assess how this precedent applies to the current case.`,
          },
        ],
        temperature: 0.2,
        response_format: { type: 'json_object' },
      });

      const result = JSON.parse(response.choices[0].message.content || '{}');

      return {
        caseName: result.caseName || citationText,
        court: result.court || 'Unknown Court',
        decidedDate: result.decidedDate ? new Date(result.decidedDate) : null,
        summary: result.summary || '',
        keyPrinciples: result.keyPrinciples || [],
        relevanceScore: Math.min(1, Math.max(0, result.relevanceScore || 0.5)),
        matchedConcepts: result.matchedConcepts || [],
      };
    } catch (error) {
      this.logger.error('AI analysis failed', error);

      // Return basic analysis on error
      return {
        caseName: citationText,
        court: 'Unknown',
        decidedDate: null,
        summary: 'Analysis pending',
        keyPrinciples: [],
        relevanceScore: 0.5,
        matchedConcepts: [],
      };
    }
  }

  /**
   * Extract relevant context from case for analysis
   */
  private extractCaseContext(currentCase: any): string {
    const parts: string[] = [];

    if (currentCase.title) parts.push(`Title: ${currentCase.title}`);
    if (currentCase.type) parts.push(`Type: ${currentCase.type}`);
    if (currentCase.summary) parts.push(`Summary: ${currentCase.summary}`);
    if (currentCase.legalIssues) {
      parts.push(`Legal Issues: ${JSON.stringify(currentCase.legalIssues)}`);
    }

    // Include document summaries if available
    if (currentCase.documents?.length > 0) {
      const docSummaries = currentCase.documents
        .filter((d: any) => d.summary)
        .map((d: any) => d.summary)
        .join('; ');

      if (docSummaries) {
        parts.push(`Document Summaries: ${docSummaries.substring(0, 500)}`);
      }
    }

    return parts.join('\n');
  }

  /**
   * Build search query from case details
   */
  private buildSearchQueryFromCase(currentCase: any): string {
    const parts: string[] = [];

    // Add case type
    if (currentCase.type) {
      parts.push(currentCase.type.toLowerCase().replace('_', ' '));
    }

    // Extract key terms from legal issues
    if (currentCase.legalIssues && Array.isArray(currentCase.legalIssues)) {
      parts.push(...currentCase.legalIssues.slice(0, 3));
    }

    // Extract key terms from summary
    if (currentCase.summary) {
      // Simple keyword extraction (could be enhanced)
      const keywords = currentCase.summary
        .split(' ')
        .filter((word: string) => word.length > 5)
        .slice(0, 5);
      parts.push(...keywords);
    }

    return parts.join(' ');
  }

  /**
   * Search for similar cases using AI
   */
  private async searchSimilarCases(
    searchQuery: string,
    currentCase: any,
    limit: number,
  ): Promise<LegalReferenceResponse[]> {
    try {
      const response = await this.openai.chat.completions.create({
        model: 'gpt-4-turbo-preview',
        messages: [
          {
            role: 'system',
            content: `Find similar Kenya Law cases based on legal issues and case type.
            Return a JSON array of cases with:
            - citationText
            - kenyaLawUrl
            - caseName
            - court
            - decidedDate
            - summary
            - relevanceScore
            - keyPrinciples
            - matchedConcepts`,
          },
          {
            role: 'user',
            content: `Find ${limit} Kenya Law cases similar to:
            Type: ${currentCase.type}
            Issues: ${JSON.stringify(currentCase.legalIssues)}
            Search: ${searchQuery}`,
          },
        ],
        temperature: 0.3,
        response_format: { type: 'json_object' },
      });

      const result = JSON.parse(response.choices[0].message.content || '{}');
      const cases = result.cases || result.results || [];

      return cases.map((c: any) => ({
        id: '',
        citationText: c.citationText,
        kenyaLawUrl: c.kenyaLawUrl,
        caseName: c.caseName,
        court: c.court,
        decidedDate: c.decidedDate ? new Date(c.decidedDate) : undefined,
        summary: c.summary,
        relevanceScore: c.relevanceScore,
        keyPrinciples: c.keyPrinciples,
        matchedConcepts: c.matchedConcepts,
        isBindingPrecedent: this.isBindingPrecedent(c.court),
        courtHierarchy: this.getCourtHierarchy(c.court),
        createdAt: new Date(),
      }));
    } catch (error) {
      this.logger.error('Similar cases search failed', error);
      return [];
    }
  }

  /**
   * Save similar cases to database
   */
  private async saveSimilarCases(
    cases: LegalReferenceResponse[],
    caseId: string,
  ): Promise<void> {
    const references = cases.map((c) => ({
      caseId,
      citationText: c.citationText,
      kenyaLawUrl: c.kenyaLawUrl,
      caseName: c.caseName,
      court: c.court,
      decidedDate: c.decidedDate,
      summary: c.summary,
      keyPrinciples: c.keyPrinciples,
      relevanceScore: c.relevanceScore,
      matchedConcepts: c.matchedConcepts,
      courtHierarchy: c.courtHierarchy,
      isBindingPrecedent: c.isBindingPrecedent,
      cacheExpiry: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    }));

    await this.prisma.legalReference.createMany({
      data: references,
      skipDuplicates: true,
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

    return 5;
  }

  /**
   * Check if precedent is binding
   */
  private isBindingPrecedent(court: string): boolean {
    const courtLower = court.toLowerCase();
    return courtLower.includes('supreme') || courtLower.includes('appeal');
  }

  /**
   * Format legal reference for response
   */
  private formatLegalReference(ref: LegalReference): LegalReferenceResponse {
    return {
      id: ref.id,
      citationText: ref.citationText,
      kenyaLawUrl: ref.kenyaLawUrl,
      caseName: ref.caseName,
      court: ref.court,
      decidedDate: ref.decidedDate || undefined,
      summary: ref.summary || undefined,
      relevanceScore: ref.relevanceScore || undefined,
      keyPrinciples: ref.keyPrinciples,
      matchedConcepts: ref.matchedConcepts,
      isBindingPrecedent: ref.isBindingPrecedent,
      courtHierarchy: ref.courtHierarchy || undefined,
      createdAt: ref.createdAt,
    };
  }
}
