import { Injectable, Logger } from '@nestjs/common';
import { DocumentGenerationType, CaseType, CaseStatus } from '@prisma/client';
import {
  ValidationResult,
  ValidationIssue,
  DocumentGenerationContext,
  LegalStandard,
  LegalRequirement,
  KenyanLegalContext,
  CourtLevel,
  ApplicableLaw,
  ProceduralRule,
} from '../interfaces/document-generation.interface';

@Injectable()
export class LegalStandardsService {
  private readonly logger = new Logger(LegalStandardsService.name);
  private readonly kenyanLegalContext: KenyanLegalContext;

  constructor() {
    this.kenyanLegalContext = this.initializeKenyanLegalContext();
  }

  /**
   * Validate generated document against Kenyan legal standards
   */
  async validateDocument(
    content: string,
    documentType: DocumentGenerationType,
    context: DocumentGenerationContext,
  ): Promise<ValidationResult[]> {
    this.logger.log(
      `Validating ${documentType} document for case ${context.caseId}`,
    );

    const results: ValidationResult[] = [];

    // Constitutional compliance validation
    results.push(
      await this.validateConstitutionalCompliance(
        content,
        documentType,
        context,
      ),
    );

    // Procedural rules compliance
    results.push(
      await this.validateProceduralCompliance(content, documentType, context),
    );

    // Citation format validation
    results.push(await this.validateCitationFormat(content, documentType));

    // Legal reasoning structure validation
    results.push(
      await this.validateLegalReasoning(content, documentType, context),
    );

    // Court hierarchy compliance
    results.push(await this.validateCourtHierarchy(content, context));

    // Burden of proof validation
    results.push(
      await this.validateBurdenOfProof(content, documentType, context),
    );

    // Service requirements validation
    results.push(
      await this.validateServiceRequirements(content, documentType, context),
    );

    // Deadline compliance validation
    results.push(
      await this.validateDeadlineCompliance(content, documentType, context),
    );

    this.logger.log(
      `Validation completed with ${results.filter((r) => r.passed).length}/${results.length} checks passed`,
    );
    return results;
  }

  /**
   * Validate constitutional compliance (Article 50 - fair hearing, etc.)
   */
  private async validateConstitutionalCompliance(
    content: string,
    documentType: DocumentGenerationType,
    context: DocumentGenerationContext,
  ): Promise<ValidationResult> {
    const issues: ValidationIssue[] = [];
    const suggestions: string[] = [];
    let score = 1.0;

    const upperContent = content.toUpperCase();

    // Check for fair hearing provisions (Article 50)
    if (this.requiresFairHearingReference(documentType)) {
      if (
        !upperContent.includes('FAIR HEARING') &&
        !upperContent.includes('ARTICLE 50')
      ) {
        issues.push({
          type: 'WARNING',
          code: 'MISSING_FAIR_HEARING',
          message:
            'Document should reference fair hearing rights under Article 50',
          suggestion:
            'Include reference to Article 50 of the Constitution (Right to fair hearing)',
        });
        score -= 0.1;
        suggestions.push(
          'Consider adding constitutional fair hearing reference',
        );
      }
    }

    // Check for proper judicial authority reference (Article 159)
    if (this.requiresJudicialAuthorityReference(documentType)) {
      if (
        !upperContent.includes('ARTICLE 159') &&
        !upperContent.includes('JUDICIAL AUTHORITY')
      ) {
        issues.push({
          type: 'INFO',
          code: 'MISSING_JUDICIAL_AUTHORITY',
          message: 'Consider referencing Article 159 on judicial authority',
          suggestion: 'Add reference to Article 159 of the Constitution',
        });
        suggestions.push('Include proper judicial authority reference');
      }
    }

    // Check for equality before law (Article 27) if relevant
    if (this.shouldCheckEqualityProvisions(context)) {
      if (
        !upperContent.includes('ARTICLE 27') &&
        !upperContent.includes('EQUALITY')
      ) {
        suggestions.push(
          'Consider referencing equality provisions if relevant to the case',
        );
      }
    }

    // Check for access to justice (Article 48)
    if (
      documentType === DocumentGenerationType.JUDGMENT_CIVIL ||
      documentType === DocumentGenerationType.JUDGMENT_CRIMINAL
    ) {
      if (!upperContent.includes('ACCESS TO JUSTICE')) {
        suggestions.push('Consider addressing access to justice principles');
      }
    }

    return {
      validator: 'Constitutional Compliance',
      passed: issues.filter((i) => i.type === 'ERROR').length === 0,
      score,
      issues,
      suggestions,
    };
  }

  /**
   * Validate compliance with Civil Procedure Rules and Criminal Procedure Code
   */
  private async validateProceduralCompliance(
    content: string,
    documentType: DocumentGenerationType,
    context: DocumentGenerationContext,
  ): Promise<ValidationResult> {
    const issues: ValidationIssue[] = [];
    const suggestions: string[] = [];
    let score = 1.0;

    const applicableRules = this.getApplicableProceduralRules(
      documentType,
      context.caseType,
    );
    const upperContent = content.toUpperCase();

    // Validate specific procedural requirements
    for (const rule of applicableRules) {
      if (rule.mandatory) {
        const compliance = this.checkRuleCompliance(content, rule);
        if (!compliance.compliant) {
          issues.push({
            type: 'ERROR',
            code: 'PROCEDURAL_NON_COMPLIANCE',
            message: `Document does not comply with ${rule.rule}: ${rule.description}`,
            suggestion: compliance.suggestion,
          });
          score -= 0.2;
        }
      }
    }

    // Check for proper service references in relevant documents
    if (this.requiresServiceCompliance(documentType)) {
      if (
        !upperContent.includes('ORDER 5') &&
        !upperContent.includes('SERVICE')
      ) {
        issues.push({
          type: 'WARNING',
          code: 'MISSING_SERVICE_REFERENCE',
          message: 'Document should reference proper service requirements',
          suggestion: 'Include reference to Order 5 of Civil Procedure Rules',
        });
        score -= 0.1;
      }
    }

    // Check for preliminary objection compliance (Order 9 Rule 27)
    if (documentType === DocumentGenerationType.RULING_PRELIMINARY_OBJECTION) {
      if (
        !upperContent.includes('ORDER 9') &&
        !upperContent.includes('RULE 27')
      ) {
        issues.push({
          type: 'ERROR',
          code: 'MISSING_PRELIMINARY_OBJECTION_RULE',
          message:
            'Preliminary objection ruling must reference Order 9 Rule 27',
          suggestion:
            'Include reference to Order 9 Rule 27 of Civil Procedure Rules',
        });
        score -= 0.3;
      }
    }

    return {
      validator: 'Procedural Compliance',
      passed: issues.filter((i) => i.type === 'ERROR').length === 0,
      score,
      issues,
      suggestions,
    };
  }

  /**
   * Validate proper citation format for Kenyan legal documents
   */
  private async validateCitationFormat(
    content: string,
    documentType: DocumentGenerationType,
  ): Promise<ValidationResult> {
    const issues: ValidationIssue[] = [];
    const suggestions: string[] = [];
    let score = 1.0;

    // Extract all citations from content
    const citations = this.extractCitations(content);

    if (citations.length === 0 && this.requiresCitations(documentType)) {
      issues.push({
        type: 'WARNING',
        code: 'NO_CITATIONS',
        message: 'Document contains no legal citations',
        suggestion: 'Include relevant case law and statutory citations',
      });
      score -= 0.2;
    }

    // Validate each citation format
    for (const citation of citations) {
      const validation = this.validateSingleCitation(citation);
      if (!validation.valid) {
        issues.push({
          type: 'WARNING',
          code: 'INVALID_CITATION_FORMAT',
          message: `Invalid citation format: ${citation}`,
          suggestion: validation.suggestion,
        });
        score -= 0.1;
      }
    }

    // Check for proper constitutional citations
    const constitutionalCitations = citations.filter((c) =>
      c.includes('Constitution'),
    );
    if (constitutionalCitations.length > 0) {
      for (const citation of constitutionalCitations) {
        if (!citation.includes('2010')) {
          suggestions.push(
            'Ensure constitutional references specify "Constitution of Kenya 2010"',
          );
        }
      }
    }

    return {
      validator: 'Citation Format',
      passed: issues.filter((i) => i.type === 'ERROR').length === 0,
      score,
      issues,
      suggestions,
    };
  }

  /**
   * Validate legal reasoning structure (IRAC format)
   */
  private async validateLegalReasoning(
    content: string,
    documentType: DocumentGenerationType,
    context: DocumentGenerationContext,
  ): Promise<ValidationResult> {
    const issues: ValidationIssue[] = [];
    const suggestions: string[] = [];
    let score = 1.0;

    if (!this.requiresLegalReasoning(documentType)) {
      return {
        validator: 'Legal Reasoning',
        passed: true,
        score: 1.0,
        issues: [],
        suggestions: [],
      };
    }

    const sections = this.identifyDocumentSections(content);

    // Check for Issues identification
    if (!sections.hasIssues) {
      issues.push({
        type: 'WARNING',
        code: 'MISSING_ISSUES_SECTION',
        message:
          'Document should clearly identify legal issues for determination',
        suggestion:
          'Include a section identifying the legal issues to be determined',
      });
      score -= 0.2;
    }

    // Check for Rule/Law application
    if (!sections.hasLegalRules) {
      issues.push({
        type: 'WARNING',
        code: 'MISSING_LEGAL_RULES',
        message:
          'Document should reference applicable legal rules and authorities',
        suggestion:
          'Include references to applicable statutes, constitutional provisions, and case law',
      });
      score -= 0.2;
    }

    // Check for Analysis/Application section
    if (!sections.hasAnalysis) {
      issues.push({
        type: 'ERROR',
        code: 'MISSING_ANALYSIS',
        message: 'Document must include legal analysis applying law to facts',
        suggestion:
          'Include detailed analysis applying legal principles to the facts of the case',
      });
      score -= 0.3;
    }

    // Check for Conclusion/Determination
    if (!sections.hasConclusion && this.requiresConclusion(documentType)) {
      issues.push({
        type: 'ERROR',
        code: 'MISSING_CONCLUSION',
        message: 'Document must include clear determination or conclusion',
        suggestion:
          'Include clear conclusion addressing each legal issue identified',
      });
      score -= 0.3;
    }

    return {
      validator: 'Legal Reasoning',
      passed: issues.filter((i) => i.type === 'ERROR').length === 0,
      score,
      issues,
      suggestions,
    };
  }

  /**
   * Validate court hierarchy compliance
   */
  private async validateCourtHierarchy(
    content: string,
    context: DocumentGenerationContext,
  ): Promise<ValidationResult> {
    const issues: ValidationIssue[] = [];
    const suggestions: string[] = [];
    let score = 1.0;

    const courtLevel = context.courtLevel;
    const upperContent = content.toUpperCase();

    // Check for appropriate court designation
    const courtReferences = this.extractCourtReferences(content);
    const expectedCourtRef = this.getExpectedCourtReference(courtLevel);

    if (!courtReferences.includes(expectedCourtRef.toUpperCase())) {
      issues.push({
        type: 'WARNING',
        code: 'INCORRECT_COURT_REFERENCE',
        message: `Document should reference ${expectedCourtRef} for ${courtLevel} level`,
        suggestion: `Include proper reference to ${expectedCourtRef}`,
      });
      score -= 0.1;
    }

    // Check for proper precedent hierarchy
    const precedentCompliance = this.validatePrecedentHierarchy(
      content,
      courtLevel,
    );
    if (!precedentCompliance.valid) {
      issues.push({
        type: 'WARNING',
        code: 'PRECEDENT_HIERARCHY_ISSUE',
        message: precedentCompliance.message,
        suggestion: precedentCompliance.suggestion,
      });
      score -= 0.1;
    }

    return {
      validator: 'Court Hierarchy',
      passed: issues.filter((i) => i.type === 'ERROR').length === 0,
      score,
      issues,
      suggestions,
    };
  }

  /**
   * Validate burden of proof application
   */
  private async validateBurdenOfProof(
    content: string,
    documentType: DocumentGenerationType,
    context: DocumentGenerationContext,
  ): Promise<ValidationResult> {
    const issues: ValidationIssue[] = [];
    const suggestions: string[] = [];
    let score = 1.0;

    if (!this.requiresBurdenOfProofAnalysis(documentType)) {
      return {
        validator: 'Burden of Proof',
        passed: true,
        score: 1.0,
        issues: [],
        suggestions: [],
      };
    }

    const expectedStandard = this.getExpectedBurdenOfProof(context.caseType);
    const upperContent = content.toUpperCase();

    // Check for proper burden of proof reference
    const hasBurdenReference = this.checkBurdenOfProofReference(
      content,
      expectedStandard,
    );
    if (!hasBurdenReference) {
      issues.push({
        type: 'ERROR',
        code: 'MISSING_BURDEN_OF_PROOF',
        message: `Document must reference ${expectedStandard} standard for ${context.caseType} cases`,
        suggestion: `Include reference to ${expectedStandard} burden of proof`,
      });
      score -= 0.3;
    }

    // Check for proper application of standard
    const properApplication = this.validateBurdenApplication(
      content,
      expectedStandard,
      context,
    );
    if (!properApplication.valid) {
      issues.push({
        type: 'WARNING',
        code: 'IMPROPER_BURDEN_APPLICATION',
        message: properApplication.message,
        suggestion: properApplication.suggestion,
      });
      score -= 0.2;
    }

    return {
      validator: 'Burden of Proof',
      passed: issues.filter((i) => i.type === 'ERROR').length === 0,
      score,
      issues,
      suggestions,
    };
  }

  /**
   * Initialize Kenyan legal context with applicable laws and procedures
   */
  private initializeKenyanLegalContext(): KenyanLegalContext {
    return {
      courtHierarchy: [
        {
          level: 'SUPREME',
          name: 'Supreme Court of Kenya',
          jurisdiction: ['Constitutional matters', 'Final appeals'],
          finalCourt: true,
          documentFormats: [],
        },
        {
          level: 'APPEAL',
          name: 'Court of Appeal',
          jurisdiction: ['Appeals from High Court'],
          appealFrom: ['HIGH_COURT'],
          finalCourt: false,
          documentFormats: [],
        },
        {
          level: 'HIGH_COURT',
          name: 'High Court of Kenya',
          jurisdiction: [
            'Constitutional matters',
            'Civil and criminal matters',
          ],
          appealFrom: ['MAGISTRATE'],
          finalCourt: false,
          documentFormats: [],
        },
        {
          level: 'MAGISTRATE',
          name: 'Magistrate Courts',
          jurisdiction: ['Civil and criminal matters'],
          finalCourt: false,
          documentFormats: [],
        },
      ],
      jurisdiction: {
        name: 'Kenya',
        code: 'KE',
        courts: ['SUPREME', 'APPEAL', 'HIGH_COURT', 'MAGISTRATE'],
        languages: ['EN', 'SW'],
      },
      applicableLaws: [
        {
          type: 'CONSTITUTION',
          name: 'Constitution of Kenya 2010',
          citation: 'Constitution of Kenya, 2010',
          applicableDocuments: Object.values(DocumentGenerationType),
          keyProvisions: ['Article 50', 'Article 159', 'Article 165-169'],
        },
        {
          type: 'ACT',
          name: 'Civil Procedure Act',
          citation: 'Cap 21, Laws of Kenya',
          applicableDocuments: [
            DocumentGenerationType.JUDGMENT_CIVIL,
            DocumentGenerationType.RULING_PRELIMINARY_OBJECTION,
            DocumentGenerationType.ORDER_PROCEDURAL,
          ],
          keyProvisions: ['Order 5', 'Order 9', 'Order 20'],
        },
      ],
      proceduralRules: [],
      citationFormats: [
        {
          type: 'CONSTITUTION',
          format: 'Article [number] of the Constitution of Kenya 2010',
          example: 'Article 50 of the Constitution of Kenya 2010',
          description: 'Constitutional provisions',
        },
        {
          type: 'CASE_LAW',
          format: '[Case Name] [Citation] [Court] [Year]',
          example:
            'Republic v. Independent Electoral & Boundaries Commission [2013] eKLR',
          description: 'Case law citations',
        },
      ],
    };
  }

  // Helper methods for validation

  private requiresFairHearingReference(
    documentType: DocumentGenerationType,
  ): boolean {
    switch (documentType) {
      case DocumentGenerationType.JUDGMENT_CIVIL:
      case DocumentGenerationType.JUDGMENT_CRIMINAL:
      case DocumentGenerationType.RULING_PRELIMINARY_OBJECTION:
        return true;
      default:
        return false;
    }
  }

  private requiresJudicialAuthorityReference(
    documentType: DocumentGenerationType,
  ): boolean {
    switch (documentType) {
      case DocumentGenerationType.JUDGMENT_CIVIL:
      case DocumentGenerationType.JUDGMENT_CRIMINAL:
        return true;
      default:
        return false;
    }
  }

  private shouldCheckEqualityProvisions(
    context: DocumentGenerationContext,
  ): boolean {
    // Check if case involves discrimination or equality issues
    const legalIssues = (context.legalIssues || []).join(' ').toLowerCase();
    return (
      legalIssues.includes('discrimination') ||
      legalIssues.includes('equality') ||
      legalIssues.includes('human rights')
    );
  }

  private getApplicableProceduralRules(
    documentType: DocumentGenerationType,
    caseType: CaseType,
  ): ProceduralRule[] {
    // This would return specific rules based on document type and case type
    // For now, returning basic structure
    return [
      {
        ruleSet: 'Civil Procedure Rules',
        rule: 'Order 20 Rule 1',
        description: 'Judgment and decree requirements',
        applicableStages: ['JUDGMENT'],
        applicableDocuments: [DocumentGenerationType.JUDGMENT_CIVIL],
        mandatory: true,
      },
    ];
  }

  private requiresServiceCompliance(
    documentType: DocumentGenerationType,
  ): boolean {
    switch (documentType) {
      case DocumentGenerationType.ORDER_PROCEDURAL:
      case DocumentGenerationType.RULING_PRELIMINARY_OBJECTION:
        return true;
      default:
        return false;
    }
  }

  private checkRuleCompliance(
    content: string,
    rule: ProceduralRule,
  ): { compliant: boolean; suggestion: string } {
    // Simplified compliance check - would be more sophisticated in practice
    const upperContent = content.toUpperCase();
    const compliant = upperContent.includes(rule.rule.toUpperCase());

    return {
      compliant,
      suggestion: compliant
        ? ''
        : `Include reference to ${rule.rule}: ${rule.description}`,
    };
  }

  private extractCitations(content: string): string[] {
    const citations: string[] = [];

    // Extract various citation patterns
    const patterns = [
      /\[[^\]]+\]\s*\d{4}\s*(?:KLR|eKLR)/gi,
      /Article\s+\d+[^\n]*/gi,
      /Section\s+\d+[^\n]*/gi,
      /Order\s+\d+[^\n]*/gi,
    ];

    for (const pattern of patterns) {
      const matches = content.match(pattern);
      if (matches) {
        citations.push(...matches);
      }
    }

    return citations;
  }

  private requiresCitations(documentType: DocumentGenerationType): boolean {
    switch (documentType) {
      case DocumentGenerationType.JUDGMENT_CIVIL:
      case DocumentGenerationType.JUDGMENT_CRIMINAL:
      case DocumentGenerationType.RULING_PRELIMINARY_OBJECTION:
      case DocumentGenerationType.RULING_APPLICATION:
        return true;
      default:
        return false;
    }
  }

  private validateSingleCitation(citation: string): {
    valid: boolean;
    suggestion: string;
  } {
    // Basic citation validation - would be more comprehensive
    const isValid =
      citation.length > 10 &&
      (citation.includes('KLR') ||
        citation.includes('eKLR') ||
        citation.includes('Article') ||
        citation.includes('Section'));

    return {
      valid: isValid,
      suggestion: isValid ? '' : 'Use proper Kenyan legal citation format',
    };
  }

  /**
   * Validate service requirements compliance
   */
  private async validateServiceRequirements(
    content: string,
    documentType: DocumentGenerationType,
    context: DocumentGenerationContext,
  ): Promise<ValidationResult> {
    const issues: ValidationIssue[] = [];
    const suggestions: string[] = [];
    let score = 1.0;

    if (!this.requiresServiceValidation(documentType)) {
      return {
        validator: 'Service Requirements',
        passed: true,
        score: 1.0,
        issues: [],
        suggestions: [],
      };
    }

    const upperContent = content.toUpperCase();

    // Check for proper service references
    if (
      !upperContent.includes('SERVICE') &&
      !upperContent.includes('ORDER 5')
    ) {
      issues.push({
        type: 'WARNING',
        code: 'MISSING_SERVICE_REFERENCE',
        message: 'Document should reference proper service requirements',
        suggestion: 'Include reference to Order 5 of Civil Procedure Rules',
      });
      score -= 0.1;
    }

    // Check for proper service timeline (15 days for defense)
    if (this.shouldCheckServiceTimeline(documentType, context)) {
      if (!this.hasProperServiceTimeline(content)) {
        suggestions.push(
          'Consider referencing the 15-day response period after service',
        );
      }
    }

    return {
      validator: 'Service Requirements',
      passed: issues.filter((i) => i.type === 'ERROR').length === 0,
      score,
      issues,
      suggestions,
    };
  }

  /**
   * Validate deadline compliance (30-day judgment rule, etc.)
   */
  private async validateDeadlineCompliance(
    content: string,
    documentType: DocumentGenerationType,
    context: DocumentGenerationContext,
  ): Promise<ValidationResult> {
    const issues: ValidationIssue[] = [];
    const suggestions: string[] = [];
    let score = 1.0;

    // Check 30-day judgment delivery rule
    if (
      documentType === DocumentGenerationType.JUDGMENT_CIVIL ||
      documentType === DocumentGenerationType.JUDGMENT_CRIMINAL
    ) {
      const judgmentDate = this.extractJudgmentDate(content);
      if (judgmentDate && context.nextHearingDate) {
        const daysDifference = this.calculateDaysDifference(
          context.nextHearingDate,
          judgmentDate,
        );
        if (daysDifference > 30) {
          issues.push({
            type: 'WARNING',
            code: 'JUDGMENT_DEADLINE_EXCEEDED',
            message: `Judgment delivered ${daysDifference} days after hearing (exceeds 30-day rule)`,
            suggestion: 'Consider addressing any delays in judgment delivery',
          });
          score -= 0.1;
        }
      }
    }

    return {
      validator: 'Deadline Compliance',
      passed: issues.filter((i) => i.type === 'ERROR').length === 0,
      score,
      issues,
      suggestions,
    };
  }

  // Additional helper methods

  private requiresLegalReasoning(
    documentType: DocumentGenerationType,
  ): boolean {
    switch (documentType) {
      case DocumentGenerationType.JUDGMENT_CIVIL:
      case DocumentGenerationType.JUDGMENT_CRIMINAL:
      case DocumentGenerationType.RULING_PRELIMINARY_OBJECTION:
      case DocumentGenerationType.RULING_APPLICATION:
        return true;
      default:
        return false;
    }
  }

  private identifyDocumentSections(content: string): {
    hasIssues: boolean;
    hasLegalRules: boolean;
    hasAnalysis: boolean;
    hasConclusion: boolean;
  } {
    const upperContent = content.toUpperCase();

    return {
      hasIssues:
        upperContent.includes('ISSUES') ||
        upperContent.includes('DETERMINATION'),
      hasLegalRules:
        upperContent.includes('LAW') ||
        upperContent.includes('STATUTE') ||
        upperContent.includes('CONSTITUTION'),
      hasAnalysis:
        upperContent.includes('ANALYSIS') ||
        upperContent.includes('CONSIDER') ||
        upperContent.includes('APPLY'),
      hasConclusion:
        upperContent.includes('CONCLUSION') ||
        upperContent.includes('DETERMINE') ||
        upperContent.includes('ORDER'),
    };
  }

  private requiresConclusion(documentType: DocumentGenerationType): boolean {
    switch (documentType) {
      case DocumentGenerationType.JUDGMENT_CIVIL:
      case DocumentGenerationType.JUDGMENT_CRIMINAL:
      case DocumentGenerationType.RULING_PRELIMINARY_OBJECTION:
      case DocumentGenerationType.RULING_APPLICATION:
        return true;
      default:
        return false;
    }
  }

  private extractCourtReferences(content: string): string[] {
    const references: string[] = [];
    const patterns = [
      /HIGH COURT/gi,
      /COURT OF APPEAL/gi,
      /SUPREME COURT/gi,
      /MAGISTRATE/gi,
    ];

    for (const pattern of patterns) {
      const matches = content.match(pattern);
      if (matches) {
        references.push(...matches.map((m) => m.toUpperCase()));
      }
    }

    return references;
  }

  private getExpectedCourtReference(courtLevel: string): string {
    const courtMap: Record<string, string> = {
      SUPREME: 'SUPREME COURT',
      APPEAL: 'COURT OF APPEAL',
      HIGH_COURT: 'HIGH COURT',
      MAGISTRATE: 'MAGISTRATE',
    };

    return courtMap[courtLevel] || courtLevel;
  }

  private validatePrecedentHierarchy(
    content: string,
    courtLevel: string,
  ): { valid: boolean; message: string; suggestion: string } {
    // Basic precedent hierarchy check
    // In practice, this would be more sophisticated
    return {
      valid: true,
      message: '',
      suggestion: '',
    };
  }

  private requiresBurdenOfProofAnalysis(
    documentType: DocumentGenerationType,
  ): boolean {
    switch (documentType) {
      case DocumentGenerationType.JUDGMENT_CIVIL:
      case DocumentGenerationType.JUDGMENT_CRIMINAL:
        return true;
      default:
        return false;
    }
  }

  private getExpectedBurdenOfProof(caseType: CaseType): string {
    const burdenMap: Record<CaseType, string> = {
      CRIMINAL: 'beyond reasonable doubt',
      CIVIL: 'balance of probabilities',
      COMMERCIAL: 'balance of probabilities',
      FAMILY: 'balance of probabilities',
      LAND: 'balance of probabilities',
      SUCCESSION: 'balance of probabilities',
      CONSTITUTIONAL: 'balance of probabilities',
      ELECTION_PETITION: 'beyond reasonable doubt',
      JUDICIAL_REVIEW: 'balance of probabilities',
      EMPLOYMENT: 'balance of probabilities',
      TAX: 'balance of probabilities',
    };

    return burdenMap[caseType] || 'balance of probabilities';
  }

  private checkBurdenOfProofReference(
    content: string,
    expectedStandard: string,
  ): boolean {
    const upperContent = content.toUpperCase();
    const upperStandard = expectedStandard.toUpperCase();

    return (
      upperContent.includes(upperStandard) ||
      upperContent.includes('BURDEN OF PROOF') ||
      upperContent.includes('STANDARD OF PROOF')
    );
  }

  private validateBurdenApplication(
    content: string,
    expectedStandard: string,
    context: DocumentGenerationContext,
  ): { valid: boolean; message: string; suggestion: string } {
    const upperContent = content.toUpperCase();
    const hasProperApplication =
      upperContent.includes(expectedStandard.toUpperCase()) &&
      upperContent.includes('EVIDENCE') &&
      upperContent.includes('PROOF');

    return {
      valid: hasProperApplication,
      message: hasProperApplication
        ? ''
        : `Document should properly apply ${expectedStandard} standard`,
      suggestion: hasProperApplication
        ? ''
        : `Ensure evidence is evaluated according to ${expectedStandard} standard`,
    };
  }

  private requiresServiceValidation(
    documentType: DocumentGenerationType,
  ): boolean {
    switch (documentType) {
      case DocumentGenerationType.ORDER_PROCEDURAL:
      case DocumentGenerationType.RULING_PRELIMINARY_OBJECTION:
        return true;
      default:
        return false;
    }
  }

  private shouldCheckServiceTimeline(
    documentType: DocumentGenerationType,
    context: DocumentGenerationContext,
  ): boolean {
    return (
      documentType === DocumentGenerationType.ORDER_PROCEDURAL &&
      context.caseStatus.toString().includes('SERVICE')
    );
  }

  private hasProperServiceTimeline(content: string): boolean {
    const upperContent = content.toUpperCase();
    return (
      upperContent.includes('15 DAYS') ||
      upperContent.includes('FIFTEEN DAYS') ||
      upperContent.includes('RESPONSE PERIOD')
    );
  }

  private extractJudgmentDate(content: string): Date | null {
    // Extract date from judgment content
    const datePatterns = [
      /DELIVERED\s+(?:ON\s+)?(\d{1,2}\/\d{1,2}\/\d{4})/i,
      /DATED\s+(?:AT\s+\w+\s+)?(?:THIS\s+)?(\d{1,2}(?:st|nd|rd|th)?\s+day\s+of\s+\w+,?\s+\d{4})/i,
    ];

    for (const pattern of datePatterns) {
      const match = content.match(pattern);
      if (match) {
        try {
          return new Date(match[1]);
        } catch {
          continue;
        }
      }
    }

    return null;
  }

  private calculateDaysDifference(date1: Date, date2: Date): number {
    const timeDiff = Math.abs(date2.getTime() - date1.getTime());
    return Math.ceil(timeDiff / (1000 * 3600 * 24));
  }

  /**
   * Get overall document validation score
   */
  async getOverallValidationScore(
    results: ValidationResult[],
  ): Promise<number> {
    if (results.length === 0) return 0;

    const totalScore = results.reduce(
      (sum, result) => sum + (result.score || 0),
      0,
    );
    return totalScore / results.length;
  }

  /**
   * Get validation summary
   */
  getValidationSummary(results: ValidationResult[]): {
    overallScore: number;
    totalChecks: number;
    passedChecks: number;
    failedChecks: number;
    criticalIssues: number;
    warnings: number;
    suggestions: number;
  } {
    const overallScore =
      results.reduce((sum, r) => sum + (r.score || 0), 0) / results.length;
    const totalChecks = results.length;
    const passedChecks = results.filter((r) => r.passed).length;
    const failedChecks = totalChecks - passedChecks;

    const allIssues = results.flatMap((r) => r.issues || []);
    const criticalIssues = allIssues.filter((i) => i.type === 'ERROR').length;
    const warnings = allIssues.filter((i) => i.type === 'WARNING').length;
    const suggestions = results.reduce(
      (sum, r) => sum + (r.suggestions?.length || 0),
      0,
    );

    return {
      overallScore,
      totalChecks,
      passedChecks,
      failedChecks,
      criticalIssues,
      warnings,
      suggestions,
    };
  }
}
