import { Injectable, Logger } from '@nestjs/common';
import { CitationResult } from '../dto/legal-research.dto';

@Injectable()
export class CitationExtractorService {
  private readonly logger = new Logger(CitationExtractorService.name);

  // Kenyan citation patterns
  private readonly patterns = {
    // [Year] eKLR or [Year] KLR format
    klr: /\[(\d{4})\]\s*(eKLR|KLR)/gi,

    // Civil/Criminal Appeal format: Civil Appeal No. X of Year
    appeal:
      /(Civil|Criminal|Election|Constitutional)\s+Appeal\s+No\.\s*(\d+)\s+of\s+(\d{4})/gi,

    // Petition format: Petition No. X of Year
    petition:
      /(Civil|Criminal|Constitutional|Election|Misc\.|Miscellaneous)?\s*Petition\s+No\.\s*(\d+)\s+of\s+(\d{4})/gi,

    // Application format: Application No. X of Year
    application:
      /(Civil|Criminal|Constitutional|Misc\.|Miscellaneous)?\s*Application\s+No\.\s*(\d+)\s+of\s+(\d{4})/gi,

    // Case format: Case No. X of Year or HC/CA/SC Case No.
    caseNumber:
      /(HC|CA|SC|HCCC|HCCR|ELC|ELRC)?\s*Case\s+No\.\s*(\d+)\s+of\s+(\d{4})/gi,

    // Judicial Review format
    judicialReview:
      /Judicial\s+Review\s+(No\.|Misc\.)\s*(\d+)\s+of\s+(\d{4})/gi,

    // Full citation with parties: Name v Name [Year] eKLR
    fullCitation:
      /([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*)\s+v\.?\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*)\s*\[(\d{4})\]\s*(eKLR|KLR)/gi,
  };

  /**
   * Extract all citations from text
   */
  extractCitations(text: string): CitationResult[] {
    if (!text) {
      return [];
    }

    const citations: CitationResult[] = [];
    const processedCitations = new Set<string>();

    // Extract KLR citations
    this.extractKLRCitations(text, citations, processedCitations);

    // Extract Appeal citations
    this.extractAppealCitations(text, citations, processedCitations);

    // Extract Petition citations
    this.extractPetitionCitations(text, citations, processedCitations);

    // Extract Application citations
    this.extractApplicationCitations(text, citations, processedCitations);

    // Extract Case Number citations
    this.extractCaseNumberCitations(text, citations, processedCitations);

    // Extract Judicial Review citations
    this.extractJudicialReviewCitations(text, citations, processedCitations);

    // Extract Full citations with party names
    this.extractFullCitations(text, citations, processedCitations);

    // Sort by position in text
    citations.sort((a, b) => a.position - b.position);

    this.logger.log(`Extracted ${citations.length} citations from text`);
    return citations;
  }

  private extractKLRCitations(
    text: string,
    citations: CitationResult[],
    processedCitations: Set<string>,
  ): void {
    let match;
    this.patterns.klr.lastIndex = 0;

    while ((match = this.patterns.klr.exec(text)) !== null) {
      const citationText = match[0];

      if (!processedCitations.has(citationText)) {
        processedCitations.add(citationText);

        citations.push({
          citationText,
          year: match[1],
          caseType: match[2], // eKLR or KLR
          confidence: 0.95,
          position: match.index,
          context: this.extractContext(text, match.index, 50),
        });
      }
    }
  }

  private extractAppealCitations(
    text: string,
    citations: CitationResult[],
    processedCitations: Set<string>,
  ): void {
    let match;
    this.patterns.appeal.lastIndex = 0;

    while ((match = this.patterns.appeal.exec(text)) !== null) {
      const citationText = match[0];

      if (!processedCitations.has(citationText)) {
        processedCitations.add(citationText);

        citations.push({
          citationText,
          caseType: `${match[1]} Appeal`,
          caseNumber: match[2],
          year: match[3],
          confidence: 0.95,
          position: match.index,
          context: this.extractContext(text, match.index, 50),
        });
      }
    }
  }

  private extractPetitionCitations(
    text: string,
    citations: CitationResult[],
    processedCitations: Set<string>,
  ): void {
    let match;
    this.patterns.petition.lastIndex = 0;

    while ((match = this.patterns.petition.exec(text)) !== null) {
      const citationText = match[0];

      if (!processedCitations.has(citationText)) {
        processedCitations.add(citationText);

        citations.push({
          citationText,
          caseType: match[1] ? `${match[1]} Petition` : 'Petition',
          caseNumber: match[2],
          year: match[3],
          confidence: 0.95,
          position: match.index,
          context: this.extractContext(text, match.index, 50),
        });
      }
    }
  }

  private extractApplicationCitations(
    text: string,
    citations: CitationResult[],
    processedCitations: Set<string>,
  ): void {
    let match;
    this.patterns.application.lastIndex = 0;

    while ((match = this.patterns.application.exec(text)) !== null) {
      const citationText = match[0];

      if (!processedCitations.has(citationText)) {
        processedCitations.add(citationText);

        citations.push({
          citationText,
          caseType: match[1] ? `${match[1]} Application` : 'Application',
          caseNumber: match[2],
          year: match[3],
          confidence: 0.95,
          position: match.index,
          context: this.extractContext(text, match.index, 50),
        });
      }
    }
  }

  private extractCaseNumberCitations(
    text: string,
    citations: CitationResult[],
    processedCitations: Set<string>,
  ): void {
    let match;
    this.patterns.caseNumber.lastIndex = 0;

    while ((match = this.patterns.caseNumber.exec(text)) !== null) {
      const citationText = match[0];

      if (!processedCitations.has(citationText)) {
        processedCitations.add(citationText);

        citations.push({
          citationText,
          court: match[1] || undefined,
          caseNumber: match[2],
          year: match[3],
          confidence: 0.9,
          position: match.index,
          context: this.extractContext(text, match.index, 50),
        });
      }
    }
  }

  private extractJudicialReviewCitations(
    text: string,
    citations: CitationResult[],
    processedCitations: Set<string>,
  ): void {
    let match;
    this.patterns.judicialReview.lastIndex = 0;

    while ((match = this.patterns.judicialReview.exec(text)) !== null) {
      const citationText = match[0];

      if (!processedCitations.has(citationText)) {
        processedCitations.add(citationText);

        citations.push({
          citationText,
          caseType: 'Judicial Review',
          caseNumber: match[2],
          year: match[3],
          confidence: 0.95,
          position: match.index,
          context: this.extractContext(text, match.index, 50),
        });
      }
    }
  }

  private extractFullCitations(
    text: string,
    citations: CitationResult[],
    processedCitations: Set<string>,
  ): void {
    let match;
    this.patterns.fullCitation.lastIndex = 0;

    while ((match = this.patterns.fullCitation.exec(text)) !== null) {
      const citationText = match[0];

      if (!processedCitations.has(citationText)) {
        processedCitations.add(citationText);

        citations.push({
          citationText,
          year: match[3],
          caseType: match[4], // eKLR or KLR
          confidence: 1.0, // Highest confidence for full citations
          position: match.index,
          context: this.extractContext(text, match.index, 50),
        });
      }
    }
  }

  /**
   * Extract context around a citation
   */
  private extractContext(
    text: string,
    position: number,
    radius: number,
  ): string {
    const start = Math.max(0, position - radius);
    const end = Math.min(text.length, position + radius);

    let context = text.substring(start, end);

    // Add ellipsis if truncated
    if (start > 0) context = '...' + context;
    if (end < text.length) context = context + '...';

    return context.trim();
  }

  /**
   * Parse a citation to extract structured information
   */
  parseCitation(citationText: string): {
    type: string;
    court?: string;
    caseNumber?: string;
    year?: string;
    parties?: { plaintiff?: string; defendant?: string };
  } {
    // Try to match against all patterns
    for (const [patternName, pattern] of Object.entries(this.patterns)) {
      pattern.lastIndex = 0;
      const match = pattern.exec(citationText);

      if (match) {
        switch (patternName) {
          case 'klr':
            return {
              type: match[2],
              year: match[1],
            };

          case 'appeal':
            return {
              type: `${match[1]} Appeal`,
              caseNumber: match[2],
              year: match[3],
            };

          case 'petition':
            return {
              type: match[1] ? `${match[1]} Petition` : 'Petition',
              caseNumber: match[2],
              year: match[3],
            };

          case 'application':
            return {
              type: match[1] ? `${match[1]} Application` : 'Application',
              caseNumber: match[2],
              year: match[3],
            };

          case 'caseNumber':
            return {
              type: 'Case',
              court: match[1],
              caseNumber: match[2],
              year: match[3],
            };

          case 'judicialReview':
            return {
              type: 'Judicial Review',
              caseNumber: match[2],
              year: match[3],
            };

          case 'fullCitation':
            return {
              type: match[4],
              year: match[3],
              parties: {
                plaintiff: match[1],
                defendant: match[2],
              },
            };
        }
      }
    }

    return { type: 'Unknown' };
  }
}
