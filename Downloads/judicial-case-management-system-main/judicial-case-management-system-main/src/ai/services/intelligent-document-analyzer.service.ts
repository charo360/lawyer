import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { OpenAI } from 'openai';
import {
  CaseStatus,
  CaseType,
  DocumentGenerationType,
  GenerationTriggerType,
} from '@prisma/client';

export interface DocumentRequirement {
  documentType: DocumentGenerationType;
  required: boolean;
  priority: 'HIGH' | 'MEDIUM' | 'LOW';
  reason: string;
  missingInputs?: string[];
  canGenerate: boolean;
  shouldUseChat: boolean;
}

export interface CaseAnalysisResult {
  caseId: string;
  currentStage: string;
  stageConfidence: number;
  recommendedAction:
    | 'GENERATE_DOCUMENT'
    | 'USE_CHAT'
    | 'NO_ACTION_NEEDED';
  documentRequirements: DocumentRequirement[];
  missingCriticalInputs: string[];
  legalCompliance: {
    issues: string[];
    warnings: string[];
    suggestions: string[];
  };
  nextSteps: string[];
  aiRecommendation: string;
}

export interface ChargeSheetValidation {
  isValid: boolean;
  confidence: number;
  errors: Array<{
    type: 'STATUTORY' | 'PROCEDURAL' | 'JURISDICTIONAL' | 'FORMATTING';
    description: string;
    correction: string;
    severity: 'CRITICAL' | 'WARNING' | 'SUGGESTION';
  }>;
  recommendations: string[];
  compliance: {
    constitution: boolean;
    procedure: boolean;
    jurisdiction: boolean;
  };
}

@Injectable()
export class IntelligentDocumentAnalyzerService {
  private readonly logger = new Logger(IntelligentDocumentAnalyzerService.name);
  private readonly openai: OpenAI;

  constructor(private readonly prismaService: PrismaService) {
    this.openai = new OpenAI({
      apiKey: process.env.OPENAI_API_KEY,
    });
  }

  /**
   * Intelligently analyze case and determine document requirements
   */
  async analyzeCaseRequirements(caseId: string): Promise<CaseAnalysisResult> {
    this.logger.log(`Analyzing case requirements for case: ${caseId}`);

    try {
      // Gather comprehensive case context
      const caseContext = await this.gatherCaseContext(caseId);

      // Use AI to analyze the case and determine requirements
      const analysis = await this.performIntelligentAnalysis(caseContext);

      return analysis;
    } catch (error) {
      this.logger.error(
        `Failed to analyze case requirements: ${error.message}`,
      );
      throw new Error(`Case analysis failed: ${error.message}`);
    }
  }

  /**
   * Validate charge sheet for criminal cases using AI
   */
  async validateChargeSheet(
    caseId: string,
    chargeSheetContent?: string,
  ): Promise<ChargeSheetValidation> {
    this.logger.log(`Validating charge sheet for case: ${caseId}`);

    try {
      const caseData = await this.getCaseWithDocuments(caseId);

      if (caseData.type !== CaseType.CRIMINAL) {
        throw new Error(
          'Charge sheet validation is only applicable to criminal cases',
        );
      }

      // Extract charge sheet content if not provided
      let content = chargeSheetContent;
      if (!content) {
        const chargeSheet = caseData.documents?.find(
          (doc: any) =>
            doc.documentType === 'CHARGE_SHEET' ||
            doc.documentType === 'PLAINT',
        );

        if (!chargeSheet) {
          throw new Error('No charge sheet found in case documents');
        }

        content = chargeSheet.extractedText || '';
      }

      if (!content || !content.trim()) {
        throw new Error('Charge sheet content is empty');
      }

      // Use AI to validate the charge sheet
      const validation = await this.performChargeSheetValidation(
        content,
        caseData,
      );

      return validation;
    } catch (error) {
      this.logger.error(`Charge sheet validation failed: ${error.message}`);
      throw error;
    }
  }

  /**
   * Determine if case should use chat vs document generation
   */
  async determineActionType(
    caseId: string,
    userIntent: string,
  ): Promise<'GENERATE_DOCUMENT' | 'USE_CHAT'> {
    this.logger.log(
      `Determining action type for case: ${caseId}, intent: ${userIntent}`,
    );

    try {
      const caseContext = await this.gatherCaseContext(caseId);

      const prompt = `
As a Kenyan legal expert, analyze this case and user intent to determine the appropriate action:

CASE CONTEXT:
- Case Number: ${caseContext.caseNumber}
- Type: ${caseContext.type}
- Status: ${caseContext.status}
- Current Documents: ${(caseContext.documents || []).map((d) => `${d.documentType}: ${d.originalName}`).join(', ')}

USER INTENT: "${userIntent}"

Determine the most appropriate action:
1. GENERATE_DOCUMENT - If a specific judicial document should be generated (generate with available information even if some details are missing)
2. USE_CHAT - If this is a legal inquiry, research question, or needs interactive discussion

Consider Kenyan legal procedure:
- Civil Stage 5 (Trial/Hearing): Generally use chat for legal inquiries during hearings
- Document generation: For official court orders, judgments, rulings (AI will work with available information)
- Legal research: Use chat for precedent searches, law clarification

IMPORTANT: If document generation is requested, choose GENERATE_DOCUMENT even if some information is missing. The AI will generate the document with available information and note any gaps.

Respond with just the action type and brief reasoning (max 2 sentences).
`;

      const completion = await this.openai.chat.completions.create({
        model: 'gpt-4o',
        messages: [
          {
            role: 'system',
            content:
              'You are a Kenyan legal expert specializing in court procedures and document requirements. You prefer to generate documents with available information rather than blocking users.',
          },
          { role: 'user', content: prompt },
        ],
        temperature: 0.3,
        max_tokens: 200,
      });

      const response = completion.choices[0]?.message?.content || '';

      // Extract action type from response
      if (response.includes('GENERATE_DOCUMENT')) return 'GENERATE_DOCUMENT';
      if (response.includes('USE_CHAT')) return 'USE_CHAT';

      // Default to document generation for document-related intents, otherwise chat
      const documentKeywords = ['generate', 'create', 'draft', 'prepare', 'write', 'judgment', 'ruling', 'order'];
      const lowerIntent = userIntent.toLowerCase();
      if (documentKeywords.some(keyword => lowerIntent.includes(keyword))) {
        return 'GENERATE_DOCUMENT';
      }

      return 'USE_CHAT';
    } catch (error) {
      this.logger.error(`Failed to determine action type: ${error.message}`);
      return 'USE_CHAT';
    }
  }

  /**
   * Get intelligent document generation suggestions
   */
  async getDocumentSuggestions(
    caseId: string,
    userRequest?: string,
  ): Promise<{
    suggestedDocuments: DocumentGenerationType[];
    reasons: string[];
    confidence: number;
    requiredInputs: string[];
    canProceed: boolean;
  }> {
    this.logger.log(`Getting document suggestions for case: ${caseId}`);

    try {
      const analysis = await this.analyzeCaseRequirements(caseId);

      const viable = analysis.documentRequirements.filter(
        (req) => req.canGenerate,
      );
      const highPriority = viable.filter((req) => req.priority === 'HIGH');

      return {
        suggestedDocuments: (highPriority.length > 0
          ? highPriority
          : viable
        ).map((req) => req.documentType),
        reasons: viable.map((req) => req.reason),
        confidence: analysis.stageConfidence,
        requiredInputs: analysis.missingCriticalInputs,
        canProceed: viable.length > 0,
      };
    } catch (error) {
      this.logger.error(`Failed to get document suggestions: ${error.message}`);
      throw error;
    }
  }

  // Private helper methods

  private async gatherCaseContext(caseId: string) {
    const caseData = await this.getCaseWithDocuments(caseId);

    return {
      caseId: caseData.id,
      caseNumber: caseData.caseNumber,
      title: caseData.title,
      type: caseData.type,
      status: caseData.status,
      filingDate: caseData.filingDate,
      facts: caseData.facts,
      legalIssues: Array.isArray(caseData.legalIssues)
        ? caseData.legalIssues
        : [],
      isUrgent: caseData.isUrgent,
      parties: caseData.parties,
      advocates: caseData.advocates,
      claimAmount: caseData.claimAmount,
      currentStage: this.mapStatusToStage(caseData.status),

      documents:
        caseData.documents?.map((doc: any) => ({
          id: doc.id,
          originalName: doc.originalName,
          documentType: doc.documentType,
          extractedText: doc.extractedText?.substring(0, 2000), // Limit for context
          summary: doc.summary,
          keyPoints: Array.isArray(doc.keyPoints) ? doc.keyPoints : [],
          uploadedAt: doc.uploadedAt,
        })) || [],

      generatedDocuments:
        caseData.generatedDocuments?.map((doc: any) => ({
          id: doc.id,
          documentType: doc.documentType,
          title: doc.title,
          status: doc.status,
          createdAt: doc.createdAt,
        })) || [],

      recentActivity: [],
    };
  }

  private async getCaseWithDocuments(caseId: string) {
    const caseData = await this.prismaService.case.findUnique({
      where: { id: caseId },
      include: {
        documents: {
          orderBy: { uploadedAt: 'desc' },
          select: {
            id: true,
            originalName: true,
            documentType: true,
            extractedText: true,
            summary: true,
            keyPoints: true,
            uploadedAt: true,
          },
        },
        generatedDocuments: {
          where: { isLatest: true },
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            documentType: true,
            title: true,
            status: true,
            createdAt: true,
          },
        },
      },
    });

    if (!caseData) {
      throw new Error(`Case with ID ${caseId} not found`);
    }

    return caseData;
  }

  private async performIntelligentAnalysis(
    caseContext: any,
  ): Promise<CaseAnalysisResult> {
    this.logger.debug(`Performing AI analysis for case: ${caseContext.caseId}`);
    this.logger.debug(`Case context: ${JSON.stringify(caseContext, null, 2)}`);

    const prompt = `
As a highly experienced Kenyan judge and legal expert, analyze this case and provide comprehensive guidance:

CASE DETAILS:
- Case Number: ${caseContext.caseNumber}
- Title: ${caseContext.title}
- Type: ${caseContext.type}
- Status: ${caseContext.status}
- Current Stage: ${caseContext.currentStage}
- Filing Date: ${caseContext.filingDate}
- Facts: ${caseContext.facts || 'Not provided'}
- Legal Issues: ${(caseContext.legalIssues || []).join(', ')}
- Is Urgent: ${caseContext.isUrgent}

DOCUMENTS FILED:
${(caseContext.documents || []).map((doc) => `- ${doc.documentType}: ${doc.originalName}`).join('\n')}

GENERATED DOCUMENTS:
${(caseContext.generatedDocuments || []).map((doc) => `- ${doc.documentType}: ${doc.title} (${doc.status})`).join('\n')}

Based on Kenyan legal procedure, Civil Procedure Rules, and current case status, provide:

IMPORTANT: Always set canGenerate to TRUE for all documents unless absolutely impossible.
The AI document generator can work with minimal information and will create professional legal documents.

1. CURRENT STAGE ASSESSMENT (high confidence):
   - What procedural stage is this case actually in?
   - Confidence level (0-1)

2. DOCUMENT REQUIREMENTS:
   For each potential document type, assess:
   - Is it required at this stage?
   - Priority level (HIGH/MEDIUM/LOW)
   - Can it be generated with available information? (ALWAYS TRUE unless impossible)
   - What inputs are missing (if any)? (Keep this minimal - generator can fill gaps)
   - Should this use chat instead of generation? (ALWAYS FALSE unless very complex)

3. LEGAL COMPLIANCE:
   - Any procedural issues or violations?
   - Missing deadlines or requirements?
   - Constitutional compliance concerns?

4. RECOMMENDED ACTION:
   - GENERATE_DOCUMENT (always default to generating), USE_CHAT (for complex clarifications), or NO_ACTION_NEEDED
   - Specific next steps
   - IMPORTANT: Always prefer GENERATE_DOCUMENT unless absolutely impossible

5. AI RECOMMENDATION:
   - Overall assessment and guidance

CRITICAL: You MUST respond with a valid JSON object that matches this exact structure:

{
  "caseId": "string",
  "currentStage": "string",
  "stageConfidence": 0.95,
  "recommendedAction": "GENERATE_DOCUMENT" | "USE_CHAT" | "NO_ACTION_NEEDED",
  "documentRequirements": [
    {
      "documentType": "JUDGMENT_CIVIL" | "RULING_PRELIMINARY_OBJECTION" | "ORDER_PROCEDURAL" | etc,
      "required": true,
      "priority": "HIGH" | "MEDIUM" | "LOW",
      "reason": "string explaining why this document is needed",
      "missingInputs": ["string array of missing items"],
      "canGenerate": true | false,
      "shouldUseChat": false | true
    }
  ],
  "missingCriticalInputs": ["array of missing items"],
  "legalCompliance": {
    "issues": ["array of legal issues"],
    "warnings": ["array of warnings"],
    "suggestions": ["array of suggestions"]
  },
  "nextSteps": ["array of next steps"],
  "aiRecommendation": "string with overall recommendation"
}

Focus on Kenyan law compliance and practical court procedures. Ensure documentRequirements array has at least one entry if any document can be generated for this case stage.
`;

    const completion = await this.openai.chat.completions.create({
      model: 'gpt-4o',
      messages: [
        {
          role: 'system',
          content: `You are a senior Kenyan judge with expertise in:
- Constitution of Kenya 2010
- Civil Procedure Rules
- Criminal Procedure Code
- Evidence Act
- Court hierarchy and procedures
- Kenyan case law and precedents

Provide accurate, legally sound analysis based on Kenyan jurisdiction.`,
        },
        { role: 'user', content: prompt },
      ],
      temperature: 0.2,
      max_tokens: 2000,
    });

    const response = completion.choices[0]?.message?.content;
    if (!response) {
      this.logger.error('No response from AI analysis');
      throw new Error('No response from AI analysis');
    }

    this.logger.debug(`AI Analysis Response: ${response}`);

    try {
      // Parse AI response into structured format
      const analysisData = this.parseAnalysisResponse(response, caseContext);
      this.logger.debug(
        `Parsed analysis data: ${JSON.stringify(analysisData, null, 2)}`,
      );
      return analysisData;
    } catch (parseError) {
      this.logger.warn(
        `Failed to parse AI response: ${parseError.message}, using fallback analysis`,
      );
      this.logger.debug(`Raw AI response that failed to parse: ${response}`);
      return this.generateFallbackAnalysis(caseContext);
    }
  }

  private async performChargeSheetValidation(
    content: string,
    caseData: any,
  ): Promise<ChargeSheetValidation> {
    const prompt = `
As a Kenyan criminal law expert, validate this charge sheet for legal compliance:

CASE CONTEXT:
- Case Number: ${caseData.caseNumber}
- Case Type: ${caseData.type}
- Status: ${caseData.status}

CHARGE SHEET CONTENT:
${content}

Validate against Kenyan criminal procedure requirements:

1. STATUTORY COMPLIANCE:
   - Are the charges properly framed under specific statutory sections?
   - Are the elements of each offense clearly stated?
   - Proper citation of applicable laws?

2. PROCEDURAL COMPLIANCE:
   - Proper court jurisdiction stated?
   - Accused properly identified?
   - Charges clearly particularized?
   - Proper language and terminology?

3. CONSTITUTIONAL COMPLIANCE:
   - Fair hearing requirements (Article 50)?
   - Proper charge formulation?
   - Rights of accused respected?

4. JURISDICTIONAL ISSUES:
   - Correct court level for the offenses?
   - Proper territorial jurisdiction?
   - Time limitations compliance?

Identify specific errors with corrections and provide recommendations.
Respond in structured JSON format following ChargeSheetValidation interface.
`;

    const completion = await this.openai.chat.completions.create({
      model: 'gpt-4o',
      messages: [
        {
          role: 'system',
          content: `You are a senior Kenyan magistrate/judge with expertise in:
- Criminal Procedure Code
- Penal Code and specific criminal statutes
- Constitution of Kenya 2010
- Criminal law precedents
- Charge sheet formulation requirements

Provide accurate validation based on Kenyan criminal procedure.`,
        },
        { role: 'user', content: prompt },
      ],
      temperature: 0.1,
      max_tokens: 1500,
    });

    const response = completion.choices[0]?.message?.content;
    if (!response) {
      throw new Error('No response from charge sheet validation');
    }

    try {
      return this.parseChargeSheetResponse(response);
    } catch (parseError) {
      this.logger.warn(
        'Failed to parse charge sheet validation, using fallback',
      );
      return this.generateFallbackChargeSheetValidation();
    }
  }

  private parseAnalysisResponse(
    response: string,
    caseContext: any,
  ): CaseAnalysisResult {
    try {
      // Try to extract JSON from response
      const jsonMatch = response.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        // Ensure all required fields exist with proper defaults
        return {
          caseId: parsed.caseId || caseContext.caseId,
          currentStage: parsed.currentStage || caseContext.currentStage,
          stageConfidence: parsed.stageConfidence || 0.7,
          recommendedAction: parsed.recommendedAction || 'USE_CHAT',
          documentRequirements: Array.isArray(parsed.documentRequirements)
            ? parsed.documentRequirements
            : [],
          missingCriticalInputs: Array.isArray(parsed.missingCriticalInputs)
            ? parsed.missingCriticalInputs
            : [],
          legalCompliance: {
            issues: Array.isArray(parsed.legalCompliance?.issues)
              ? parsed.legalCompliance.issues
              : [],
            warnings: Array.isArray(parsed.legalCompliance?.warnings)
              ? parsed.legalCompliance.warnings
              : [],
            suggestions: Array.isArray(parsed.legalCompliance?.suggestions)
              ? parsed.legalCompliance.suggestions
              : [],
          },
          nextSteps: Array.isArray(parsed.nextSteps) ? parsed.nextSteps : [],
          aiRecommendation:
            parsed.aiRecommendation ||
            'AI analysis completed. Please review recommendations.',
        };
      }
    } catch (error) {
      this.logger.warn('JSON parsing failed, extracting structured data');
    }

    // Fallback: extract structured information from text
    return this.generateFallbackAnalysis(caseContext);
  }

  private parseChargeSheetResponse(response: string): ChargeSheetValidation {
    try {
      const jsonMatch = response.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        return JSON.parse(jsonMatch[0]);
      }
    } catch (error) {
      this.logger.warn('Charge sheet JSON parsing failed');
    }

    return this.generateFallbackChargeSheetValidation();
  }

  private generateFallbackAnalysis(caseContext: any): CaseAnalysisResult {
    return {
      caseId: caseContext.caseId,
      currentStage: caseContext.currentStage,
      stageConfidence: 0.7,
      recommendedAction: 'USE_CHAT',
      documentRequirements: [],
      missingCriticalInputs: [],
      legalCompliance: {
        issues: [],
        warnings: ['AI analysis failed - manual review recommended'],
        suggestions: ['Consult legal expert for proper case assessment'],
      },
      nextSteps: [
        'Review case documents manually',
        'Verify procedural compliance',
      ],
      aiRecommendation:
        'AI analysis encountered issues. Please review case manually or try again.',
    };
  }

  private generateFallbackChargeSheetValidation(): ChargeSheetValidation {
    return {
      isValid: false,
      confidence: 0.5,
      errors: [
        {
          type: 'PROCEDURAL',
          description: 'AI validation failed - manual review required',
          correction: 'Please have legal expert review charge sheet',
          severity: 'WARNING',
        },
      ],
      recommendations: ['Manual review by qualified legal practitioner'],
      compliance: {
        constitution: false,
        procedure: false,
        jurisdiction: false,
      },
    };
  }

  private mapStatusToStage(status: CaseStatus): string {
    // Use a switch statement for better type safety
    switch (status) {
      case CaseStatus.DRAFT:
      case CaseStatus.PLAINT_FILED:
        return 'FILING';

      case CaseStatus.AWAITING_SERVICE:
      case CaseStatus.SERVED:
      case CaseStatus.SERVICE_DISPUTED:
        return 'SERVICE';

      case CaseStatus.AWAITING_RESPONSE:
      case CaseStatus.RESPONSE_OVERDUE:
        return 'DEFENCE';

      case CaseStatus.PRELIMINARY_OBJECTION_FILED:
      case CaseStatus.OBJECTION_HEARING_SCHEDULED:
      case CaseStatus.OBJECTION_UNDER_CONSIDERATION:
      case CaseStatus.OBJECTION_UPHELD:
      case CaseStatus.OBJECTION_DISMISSED:
        return 'PRELIMINARY_OBJECTIONS';

      case CaseStatus.DEFENCE_FILED:
      case CaseStatus.REPLY_FILED:
        return 'DEFENCE';

      case CaseStatus.PLEADINGS_CLOSED:
      case CaseStatus.PRE_TRIAL_CONFERENCE:
      case CaseStatus.DIRECTIONS_ISSUED:
        return 'PRE_TRIAL';

      case CaseStatus.WITNESS_STATEMENTS_FILED:
      case CaseStatus.HEARING_SCHEDULED:
      case CaseStatus.HEARING_IN_PROGRESS:
        return 'EVIDENCE';

      case CaseStatus.SUBMISSIONS_FILED:
        return 'SUBMISSIONS';

      case CaseStatus.JUDGMENT_RESERVED:
        return 'JUDGMENT';

      case CaseStatus.JUDGMENT_DELIVERED:
      case CaseStatus.DECREE_EXTRACTED:
      case CaseStatus.SATISFIED:
      case CaseStatus.EXECUTED:
      case CaseStatus.CLOSED:
      case CaseStatus.STRUCK_OUT:
      case CaseStatus.WITHDRAWN:
      case CaseStatus.SETTLED:
        return 'POST_JUDGMENT';

      case CaseStatus.APPEALED:
      case CaseStatus.APPEAL_PENDING:
      case CaseStatus.APPEAL_DECIDED:
        return 'APPEAL';

      default:
        return 'UNKNOWN';
    }
  }
}
