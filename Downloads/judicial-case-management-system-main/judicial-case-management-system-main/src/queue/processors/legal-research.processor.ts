import { Process, Processor } from '@nestjs/bull';
import { Job } from 'bull';
import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { LegalSearchService } from '../../legal-research/services/legal-search.service';
import { SearchStrategy } from '../../legal-research/dto/legal-research.dto';

export interface LegalResearchJobData {
  caseId: string;
  priority?: number;
}

@Injectable()
@Processor('legal-research')
export class LegalResearchProcessor {
  private readonly logger = new Logger(LegalResearchProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly legalSearch: LegalSearchService,
  ) {}

  @Process('auto-research-case')
  async processAutoResearch(job: Job<LegalResearchJobData>) {
    const { caseId } = job.data;

    this.logger.log(`Starting automatic legal research for case: ${caseId}`);

    try {
      // Get case details for research
      const caseData = await this.prisma.case.findUnique({
        where: { id: caseId },
        select: {
          id: true,
          title: true,
          type: true,
          description: true,
          summary: true,
          facts: true,
          legalIssues: true,
          parties: true,
          createdBy: true,
        },
      });

      if (!caseData) {
        this.logger.warn(`Case not found: ${caseId}`);
        return;
      }

      // Build automatic search query
      const searchQuery = this.buildAutoSearchQuery(caseData);

      this.logger.log(`Auto-research query for ${caseId}: ${searchQuery}`);

      // Perform legal research using existing service
      await this.legalSearch.searchPrecedents(
        {
          query: searchQuery,
          caseId,
          limit: 8, // Get top 8 most relevant cases
          strategy: SearchStrategy.HYBRID,
        },
        caseData.createdBy || 'system',
      );

      this.logger.log(`Completed automatic legal research for case: ${caseId}`);
    } catch (error) {
      this.logger.error(`Auto-research failed for case ${caseId}`, error.stack);
      throw error;
    }
  }

  /**
   * Build intelligent search query from case data
   */
  private buildAutoSearchQuery(caseData: any): string {
    const queryParts: string[] = [];

    // Add case type (primary factor)
    if (caseData.type) {
      const caseType = caseData.type.toLowerCase().replace('_', ' ');
      queryParts.push(caseType);
    }

    // Extract key concepts from title
    if (caseData.title) {
      const titleKeywords = this.extractKeywords(caseData.title);
      queryParts.push(...titleKeywords);
    }

    // Extract key concepts from description
    if (caseData.description) {
      const descKeywords = this.extractKeywords(caseData.description, 3);
      queryParts.push(...descKeywords);
    }

    // Add legal issues if available
    if (caseData.legalIssues && Array.isArray(caseData.legalIssues)) {
      queryParts.push(...caseData.legalIssues.slice(0, 3));
    }

    // Extract key terms from summary
    if (caseData.summary) {
      const summaryKeywords = this.extractKeywords(caseData.summary, 2);
      queryParts.push(...summaryKeywords);
    }

    // Add specific legal keywords based on case type
    const legalKeywords = this.getLegalKeywords(caseData.type);
    queryParts.push(...legalKeywords);

    // Clean and join query parts
    const query = queryParts
      .filter(Boolean)
      .map((part) => part.trim())
      .filter((part) => part.length > 2)
      .slice(0, 8) // Limit to avoid too long queries
      .join(' ');

    return query || `${caseData.type} case`;
  }

  /**
   * Extract important keywords from text
   */
  private extractKeywords(text: string, limit = 3): string[] {
    if (!text) return [];

    // Common legal stop words to exclude
    const stopWords = new Set([
      'the',
      'a',
      'an',
      'and',
      'or',
      'but',
      'in',
      'on',
      'at',
      'to',
      'for',
      'of',
      'with',
      'by',
      'is',
      'are',
      'was',
      'were',
      'be',
      'been',
      'being',
      'have',
      'has',
      'had',
      'do',
      'does',
      'did',
      'will',
      'would',
      'could',
      'should',
      'may',
      'might',
      'must',
      'shall',
      'case',
      'court',
      'judge',
      'vs',
      'v',
      'versus',
      'republic',
      'kenya',
      'nairobi',
      'high',
    ]);

    // Extract words, filter, and rank by length and legal relevance
    const words = text
      .toLowerCase()
      .replace(/[^\w\s]/g, ' ')
      .split(/\s+/)
      .filter((word) => word.length > 3 && !stopWords.has(word))
      .filter((word) => /^[a-z]+$/.test(word));

    // Prefer longer, more specific terms
    const uniqueWords = [...new Set(words)]
      .sort((a, b) => b.length - a.length)
      .slice(0, limit);

    return uniqueWords;
  }

  /**
   * Get relevant legal keywords based on case type
   */
  private getLegalKeywords(caseType: string): string[] {
    const keywordMap: Record<string, string[]> = {
      CRIMINAL: ['criminal law', 'penal code', 'sentence', 'prosecution'],
      CIVIL: ['civil procedure', 'damages', 'contract', 'tort'],
      CONSTITUTIONAL: [
        'constitutional',
        'fundamental rights',
        'bill of rights',
      ],
      COMMERCIAL: ['commercial law', 'contract', 'business', 'trade'],
      FAMILY: ['family law', 'matrimonial', 'custody', 'maintenance'],
      ELECTION_PETITION: ['electoral', 'election', 'IEBC', 'petition'],
      JUDICIAL_REVIEW: ['judicial review', 'administrative', 'public body'],
    };

    return keywordMap[caseType] || [];
  }
}
