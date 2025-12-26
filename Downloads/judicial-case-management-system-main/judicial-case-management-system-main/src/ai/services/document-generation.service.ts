import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { OpenAI } from 'openai';
import {
  DocumentGenerationType,
  DocumentGenerationStatus,
  GenerationTriggerType,
  CaseStatus,
} from '@prisma/client';
import {
  DocumentGenerationContext,
  DocumentGenerationResult,
  LegalCitation,
  ProcessingStep,
  ValidationResult,
  AIGenerationParams,
} from '../interfaces/document-generation.interface';
import { IntelligentDocumentAnalyzerService } from './intelligent-document-analyzer.service';

export interface IntelligentGenerationRequest {
  caseId: string;
  userIntent: string;
  customInstructions?: string;
  documentType?: DocumentGenerationType;
  urgency?: 'LOW' | 'NORMAL' | 'HIGH';
}

export interface IntelligentGenerationResult {
  success: boolean;
  action: 'DOCUMENT_GENERATED';
  documentId?: string;
  generatedDocument?: DocumentGenerationResult;
  aiRecommendation: string;
  confidence: number;
}

@Injectable()
export class DocumentGenerationService {
  private readonly logger = new Logger(DocumentGenerationService.name);
  private readonly openai: OpenAI;

  constructor(
    private readonly prismaService: PrismaService,
    private readonly intelligentAnalyzer: IntelligentDocumentAnalyzerService,
  ) {
    this.openai = new OpenAI({
      apiKey: process.env.OPENAI_API_KEY,
    });
  }

  /**
   * Generate a judicial document based on case context and document type
   */
  async generateDocument(
    caseId: string,
    documentType: DocumentGenerationType,
    templateId?: string,
    triggerType: GenerationTriggerType = GenerationTriggerType.MANUAL,
    triggerContext?: any,
    customPrompt?: string,
    generatedBy?: string,
  ): Promise<DocumentGenerationResult> {
    const startTime = new Date();
    const processingSteps: ProcessingStep[] = [];

    try {
      this.logger.log(
        `Starting document generation for case ${caseId}, type ${documentType}`,
      );

      // Step 1: Gather case context
      const contextStep = await this.addProcessingStep(
        processingSteps,
        'GATHER_CONTEXT',
        'Gathering case context and related documents',
        async () => await this.gatherCaseContext(caseId),
      );

      if (!contextStep.success || !contextStep.data) {
        throw new Error('Failed to gather case context');
      }

      const context = contextStep.data as DocumentGenerationContext;

      // Step 2: Get or validate template
      const templateStep = await this.addProcessingStep(
        processingSteps,
        'GET_TEMPLATE',
        'Getting document template',
        async () =>
          await this.getDocumentTemplate(
            documentType,
            context.courtLevel,
            templateId,
          ),
      );

      // Step 3: Generate document content using AI (without legal research)
      const generationStep = await this.addProcessingStep(
        processingSteps,
        'AI_GENERATION',
        'Generating document content with AI',
        async () =>
          await this.generateDocumentContent(
            context,
            documentType,
            templateStep.data,
            { cases: [] }, // No auto-research - let AI use its training data
            customPrompt,
          ),
      );

      if (!generationStep.success || !generationStep.data) {
        throw new Error('Failed to generate document content');
      }

      const generatedContent = generationStep.data;

      // Step 5: Validate generated content
      const validationStep = await this.addProcessingStep(
        processingSteps,
        'VALIDATION',
        'Validating generated content against legal standards',
        async () =>
          await this.validateGeneratedContent(
            generatedContent,
            context,
            documentType,
          ),
      );

      // Step 6: Save to database
      const savedDocument = await this.saveGeneratedDocument({
        caseId,
        documentType,
        title: generatedContent.title,
        content: generatedContent.content,
        templateId,
        triggerType,
        triggerContext,
        aiModel: 'gpt-4o',
        prompt: generatedContent.prompt,
        confidence: generatedContent.confidence,
        generationTime: Date.now() - startTime.getTime(),
        citationsIncluded: generatedContent.citations,
        precedentsUsed: [], // No auto-research - AI uses its training data
        legalIssues: generatedContent.legalIssues,
        generatedBy: generatedBy || 'system',
        processingSteps,
        validationResults: validationStep.data || [],
      });

      this.logger.log(
        `Document generation completed for case ${caseId}, document ID: ${savedDocument.id}`,
      );

      return {
        success: true,
        documentId: savedDocument.id,
        title: generatedContent.title,
        content: generatedContent.content,
        confidence: generatedContent.confidence,
        generationTime: Date.now() - startTime.getTime(),
        citationsIncluded: generatedContent.citations,
        precedentsUsed: [], // No auto-research - AI uses its training data
        legalIssues: generatedContent.legalIssues,
        warnings: generatedContent.warnings,
        errors: generatedContent.errors,
        metadata: {
          aiModel: 'gpt-4o',
          prompt: generatedContent.prompt,
          templateUsed: templateId,
          generationParams: generatedContent.params,
          processingSteps,
          validationResults: validationStep.data || [],
        },
      };
    } catch (error) {
      this.logger.error(
        `Document generation failed for case ${caseId}:`,
        error,
      );
      throw new BadRequestException(
        `Document generation failed: ${error.message}`,
      );
    }
  }

  /**
   * Intelligent document generation - AI determines what to generate and how
   * Simplified: directly generates document based on user intent without workflow validation
   */
  async generateIntelligentDocument(
    request: IntelligentGenerationRequest,
    generatedBy: string,
  ): Promise<IntelligentGenerationResult> {
    this.logger.log(
      `Starting intelligent document generation for case ${request.caseId}`,
    );

    try {
      // Simplified: Just analyze case requirements for document type inference
      const analysisResult =
        await this.intelligentAnalyzer.analyzeCaseRequirements(request.caseId);

      this.logger.debug(
        `Case analysis completed, proceeding with document generation`,
      );

      // Directly generate document without workflow validation
      return await this.handleIntelligentGeneration(
        request,
        analysisResult,
        generatedBy,
      );
    } catch (error) {
      this.logger.error(
        `Intelligent generation failed for case ${request.caseId}: ${error.message}`,
      );

      // Throw error instead of redirecting to chat
      throw new BadRequestException(
        `Failed to generate document: ${error.message}. Please try again with a more specific description.`,
      );
    }
  }

  /**
   * Validate charge sheet for criminal cases
   */
  async validateChargeSheet(caseId: string, chargeSheetContent?: string) {
    this.logger.log(`Validating charge sheet for case: ${caseId}`);

    try {
      return await this.intelligentAnalyzer.validateChargeSheet(
        caseId,
        chargeSheetContent,
      );
    } catch (error) {
      this.logger.error(`Charge sheet validation failed: ${error.message}`);
      throw new BadRequestException(
        `Charge sheet validation failed: ${error.message}`,
      );
    }
  }

  /**
   * Get AI-powered document suggestions for a case
   */
  async getDocumentSuggestions(caseId: string, userRequest?: string) {
    this.logger.log(`Getting document suggestions for case: ${caseId}`);

    try {
      return await this.intelligentAnalyzer.getDocumentSuggestions(
        caseId,
        userRequest,
      );
    } catch (error) {
      this.logger.error(`Failed to get document suggestions: ${error.message}`);
      throw new BadRequestException(
        `Failed to get document suggestions: ${error.message}`,
      );
    }
  }

  // Private helper methods for intelligent generation

  private async handleIntelligentGeneration(
    request: IntelligentGenerationRequest,
    analysisResult: any,
    generatedBy: string,
  ): Promise<IntelligentGenerationResult> {
    // Determine the best document type to generate using AI
    const documentType = await this.determineOptimalDocumentType(
      request,
      analysisResult,
    );

    if (!documentType) {
      // Throw error instead of redirecting to chat
      throw new BadRequestException(
        'Unable to determine document type from your request. Please be more specific about what document you need (e.g., judgment, order, ruling).',
      );
    }

    // Check if this is a custom document type
    if (documentType === DocumentGenerationType.CUSTOM) {
      // Handle custom document generation with a different flow
      const generationResult = await this.generateCustomDocument(
        request,
        analysisResult,
        generatedBy,
      );

      return {
        success: true,
        action: 'DOCUMENT_GENERATED',
        documentId: generationResult.documentId,
        generatedDocument: generationResult,
        aiRecommendation: 'Successfully generated custom legal document',
        confidence: generationResult.confidence,
      };
    }

    // Generate the document using enhanced AI prompts for predefined types
    const generationResult = await this.generateEnhancedDocument(
      request,
      documentType,
      analysisResult,
      generatedBy,
    );

    return {
      success: true,
      action: 'DOCUMENT_GENERATED',
      documentId: generationResult.documentId,
      generatedDocument: generationResult,
      aiRecommendation: `Successfully generated ${documentType.toLowerCase().replace('_', ' ')}`,
      confidence: generationResult.confidence,
    };
  }

  private async determineOptimalDocumentType(
    request: IntelligentGenerationRequest,
    analysisResult: any,
  ): Promise<DocumentGenerationType | null> {
    // If user explicitly specified a document type, use it directly
    if (request.documentType) {
      this.logger.debug(
        `Using user-specified document type: ${request.documentType}`,
      );
      return request.documentType;
    }

    // Use AI to infer document type from user intent
    return await this.inferDocumentTypeFromIntent(
      request.userIntent,
      request.caseId,
      analysisResult,
    );
  }

  /**
   * Use GPT-4o to intelligently infer document type from natural language user intent
   */
  private async inferDocumentTypeFromIntent(
    userIntent: string,
    caseId: string,
    analysisResult: any,
  ): Promise<DocumentGenerationType | null> {
    try {
      this.logger.debug(
        `Using AI to infer document type from user intent: "${userIntent}"`,
      );

      // Get case context for better inference
      const caseData = await this.prismaService.case.findUnique({
        where: { id: caseId },
        select: {
          type: true,
          status: true,
          caseNumber: true,
        },
      });

      if (!caseData) {
        throw new Error('Case not found');
      }

      const systemPrompt = `You are a Kenyan judicial assistant specialized in court documents.
Your task is to determine which document type to generate based on the user's request.

Available document types:
- JUDGMENT_CIVIL: Final decision in a civil case (e.g., contract disputes, tort claims, property disputes)
- JUDGMENT_CRIMINAL: Final decision in a criminal case with verdict and sentencing
- RULING_PRELIMINARY_OBJECTION: Decision on preliminary objections to jurisdiction, competence, or procedure
- RULING_APPLICATION: Decision on interlocutory applications during case proceedings
- ORDER_PROCEDURAL: Procedural directions for case management (e.g., setting hearing dates, filing timelines)
- ORDER_FINAL: Final orders disposing of the case or major issues
- ORDER_INTERIM: Temporary orders pending final determination (e.g., injunctions, stays)
- DECREE: Formal expression of the judgment for execution
- NOTICE: Formal notices to parties (e.g., hearing notices, compliance notices)
- DIRECTIVE: Court directives on specific matters
- CUSTOM: Any other legal document not fitting the above categories (affidavits, memoranda, submissions, etc.)

Respond with ONLY the enum value (e.g., "JUDGMENT_CIVIL" or "ORDER_PROCEDURAL" or "CUSTOM"). No explanation needed.`;

      const userPrompt = `Case Details:
- Case Type: ${caseData.type}
- Current Status: ${caseData.status}
- Case Number: ${caseData.caseNumber}
- Current Stage: ${analysisResult.currentStage || 'Unknown'}

User Intent: "${userIntent}"

Which document type should be generated?`;

      const completion = await this.openai.chat.completions.create({
        model: 'gpt-4o',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        temperature: 0.2, // Low temperature for consistent classification
        max_tokens: 50,
      });

      const inferredType = completion.choices[0]?.message?.content?.trim();

      if (!inferredType) {
        this.logger.warn('AI did not return a document type');
        return null;
      }

      // Validate that the inferred type is a valid DocumentGenerationType
      const validTypes = Object.values(DocumentGenerationType);
      if (validTypes.includes(inferredType as DocumentGenerationType)) {
        this.logger.log(
          `AI inferred document type: ${inferredType} from intent: "${userIntent}"`,
        );
        return inferredType as DocumentGenerationType;
      } else {
        this.logger.warn(
          `AI returned invalid document type: ${inferredType}. Falling back to ORDER_PROCEDURAL`,
        );
        return DocumentGenerationType.ORDER_PROCEDURAL;
      }
    } catch (error) {
      this.logger.error(
        `Failed to infer document type from intent: ${error.message}`,
      );
      // Fallback to procedural order as a safe default
      return DocumentGenerationType.ORDER_PROCEDURAL;
    }
  }

  /**
   * Generate a custom document based on user's description
   * Uses AI to determine the best legal document format
   */
  private async generateCustomDocument(
    request: IntelligentGenerationRequest,
    analysisResult: any,
    generatedBy: string,
  ): Promise<DocumentGenerationResult> {
    const startTime = new Date();
    const processingSteps: ProcessingStep[] = [];

    try {
      this.logger.log(
        `Starting custom document generation for case ${request.caseId}`,
      );

      // Step 1: Gather case context
      const contextStep = await this.addProcessingStep(
        processingSteps,
        'GATHER_CONTEXT',
        'Gathering case context for custom document',
        async () => await this.gatherCaseContext(request.caseId),
      );

      if (!contextStep.success || !contextStep.data) {
        throw new Error('Failed to gather case context');
      }

      const context = contextStep.data as DocumentGenerationContext;

      // Step 2: Generate custom document content using AI
      const generationStep = await this.addProcessingStep(
        processingSteps,
        'AI_GENERATION',
        'Generating custom document with AI',
        async () =>
          await this.generateCustomDocumentContent(
            context,
            request,
            analysisResult,
          ),
      );

      if (!generationStep.success || !generationStep.data) {
        throw new Error('Failed to generate custom document content');
      }

      const generatedContent = generationStep.data;

      // Step 3: Save to database with CUSTOM type
      const savedDocument = await this.saveGeneratedDocument({
        caseId: request.caseId,
        documentType: DocumentGenerationType.CUSTOM,
        title: generatedContent.title,
        content: generatedContent.content,
        templateId: null,
        triggerType: GenerationTriggerType.MANUAL,
        triggerContext: {
          userIntent: request.userIntent,
          customInstructions: request.customInstructions,
          urgency: request.urgency,
        },
        aiModel: 'gpt-4o',
        prompt: generatedContent.prompt,
        confidence: generatedContent.confidence,
        generationTime: Date.now() - startTime.getTime(),
        citationsIncluded: generatedContent.citations,
        precedentsUsed: generatedContent.precedents || [],
        legalIssues: generatedContent.legalIssues || [],
        processingSteps,
        generatedBy,
      });

      return {
        success: true,
        documentId: savedDocument.id,
        title: savedDocument.title,
        content: savedDocument.content,
        confidence: savedDocument.confidence || 0.85,
        generationTime: Date.now() - startTime.getTime(),
        citationsIncluded: (savedDocument.citationsIncluded as any) || [],
        precedentsUsed: (savedDocument.precedentsUsed as any) || [],
        legalIssues: (savedDocument.legalIssues as any) || [],
        metadata: {
          aiModel: 'gpt-4o',
          prompt: generatedContent.prompt,
          templateUsed: undefined,
          documentType: DocumentGenerationType.CUSTOM,
          templateId: null,
          generationParams: {
            temperature: 0.3,
            maxTokens: 4000,
            topP: 0.9,
          },
          processingSteps,
          validationResults: [],
        },
      };
    } catch (error) {
      this.logger.error(
        `Custom document generation failed: ${error.message}`,
      );
      throw new BadRequestException(
        `Failed to generate custom document: ${error.message}`,
      );
    }
  }

  /**
   * Generate content for custom document using AI with best legal formats
   */
  private async generateCustomDocumentContent(
    context: DocumentGenerationContext,
    request: IntelligentGenerationRequest,
    analysisResult: any,
  ): Promise<any> {
    try {
      const customPrompt = this.buildCustomDocumentPrompt(
        context,
        request,
        analysisResult,
      );

      const completion = await this.openai.chat.completions.create({
        model: 'gpt-4o',
        messages: [
          {
            role: 'system',
            content: this.getSystemMessage(
              DocumentGenerationType.CUSTOM,
              'General',
            ),
          },
          {
            role: 'user',
            content: customPrompt,
          },
        ],
        temperature: 0.3,
        max_tokens: 4000,
        top_p: 0.9,
      });

      const responseContent = completion.choices[0]?.message?.content;

      if (!responseContent) {
        throw new Error('AI did not generate any content');
      }

      // Parse the response to extract document structure
      const title = this.extractTitleFromContent(responseContent, request);
      const citations = this.extractCitations(responseContent);
      const legalIssues = this.extractLegalIssues(responseContent);

      return {
        title,
        content: responseContent,
        prompt: customPrompt,
        confidence: 0.85,
        citations,
        legalIssues,
        precedents: [],
      };
    } catch (error) {
      this.logger.error(
        `Failed to generate custom document content: ${error.message}`,
      );
      throw error;
    }
  }

  /**
   * Build AI prompt for custom document generation
   * Instructs AI to use best legal document formats
   */
  private buildCustomDocumentPrompt(
    context: DocumentGenerationContext,
    request: IntelligentGenerationRequest,
    analysisResult: any,
  ): string {
    const customDescription = request.userIntent || 'Custom legal document';

    return `
# CUSTOM DOCUMENT GENERATION REQUEST

## User's Request:
"${customDescription}"

## Case Context:
- Case Number: ${context.caseNumber}
- Case Title: ${context.caseTitle}
- Case Type: ${context.caseType}
- Current Status: ${context.caseStatus}
- Court Level: ${context.courtLevel}
- Jurisdiction: ${context.jurisdiction}

## Parties:
${this.formatParties(context)}

## Case Facts:
${context.facts || 'Not provided'}

## Legal Issues:
${context.legalIssues?.join('\n') || 'Not specified'}

## AI Analysis:
- Current Stage: ${analysisResult.currentStage}
- Recommended Action: ${analysisResult.recommendedAction}
- Legal Compliance: ${analysisResult.legalCompliance?.issues?.join('; ') || 'No issues identified'}

${request.customInstructions ? `\n## Additional Instructions:\n${request.customInstructions}` : ''}

${request.urgency === 'HIGH' ? '\n⚠️ URGENT: This document requires immediate attention.\n' : ''}

## Instructions:
Based on the user's request, generate an appropriate legal document using the best format and structure for this type of document in Kenyan jurisprudence.

Your document MUST:
1. Identify the most appropriate legal document format for the user's request
2. Use proper legal document structure (heading, parties, background, analysis, determination, orders)
3. Follow Kenyan legal formatting standards and procedures
4. Include proper case citations where relevant
5. Reference applicable Kenyan statutes and constitutional provisions
6. Use professional legal language
7. Ensure compliance with Kenyan Civil/Criminal Procedure Rules
8. Include proper sections with clear headings
9. Provide well-reasoned legal analysis using IRAC methodology where appropriate
10. End with clear orders or directives

Generate a complete, professionally formatted legal document that fulfills the user's request.
`;
  }

  /**
   * Extract title from generated custom document content
   */
  private extractTitleFromContent(
    content: string,
    request: IntelligentGenerationRequest,
  ): string {
    // Try to extract title from first heading or line
    const lines = content.split('\n').filter((l) => l.trim());
    if (lines.length > 0) {
      const firstLine = lines[0]
        .replace(/^#+ /, '')
        .replace(/^\*\*/, '')
        .replace(/\*\*$/, '')
        .trim();
      if (firstLine.length > 10 && firstLine.length < 200) {
        return firstLine;
      }
    }

    // Fallback to user's request as title
    const intentWords = (request.userIntent || '').split(' ').slice(0, 10);
    return intentWords.length > 0
      ? intentWords.join(' ')
      : 'Custom Legal Document';
  }

  /**
   * Format parties information for prompt
   */
  private formatParties(context: DocumentGenerationContext): string {
    const plaintiffs = context.plaintiffs || [];
    const defendants = context.defendants || [];

    let formatted = '';

    if (plaintiffs.length > 0) {
      formatted += `Plaintiffs/Applicants:\n${plaintiffs.map((p, i) => `${i + 1}. ${p.name}${p.role ? ` (${p.role})` : ''}`).join('\n')}\n\n`;
    }

    if (defendants.length > 0) {
      formatted += `Defendants/Respondents:\n${defendants.map((d, i) => `${i + 1}. ${d.name}${d.role ? ` (${d.role})` : ''}`).join('\n')}`;
    }

    return formatted || 'Parties information not available';
  }

  private async generateEnhancedDocument(
    request: IntelligentGenerationRequest,
    documentType: DocumentGenerationType,
    analysisResult: any,
    generatedBy: string,
  ): Promise<DocumentGenerationResult> {
    // Build enhanced prompt incorporating AI analysis
    const enhancedPrompt = this.buildEnhancedPrompt(request, analysisResult);

    // Use the existing generation method with enhanced context
    return await this.generateDocument(
      request.caseId,
      documentType,
      undefined, // No fixed template - let AI decide
      GenerationTriggerType.MANUAL,
      {
        userIntent: request.userIntent,
        customInstructions: request.customInstructions,
        urgency: request.urgency,
        analysisResult: analysisResult,
      },
      enhancedPrompt,
      generatedBy,
    );
  }

  private buildEnhancedPrompt(
    request: IntelligentGenerationRequest,
    analysisResult: any,
  ): string {
    return `
USER REQUEST: "${request.userIntent}"

AI CASE ANALYSIS:
Current Stage: ${analysisResult.currentStage}
Recommended Action: ${analysisResult.recommendedAction}
Legal Compliance Issues: ${analysisResult.legalCompliance.issues.join('; ')}
AI Recommendation: ${analysisResult.aiRecommendation}

${request.customInstructions ? `ADDITIONAL INSTRUCTIONS: ${request.customInstructions}` : ''}

${request.urgency === 'HIGH' ? 'URGENT: This document requires immediate attention.' : ''}

Please generate the appropriate document considering the AI analysis and user intent.
Ensure full compliance with Kenyan legal requirements and court procedures.
`;
  }

  /**
   * Gather comprehensive case context for document generation
   */
  private async gatherCaseContext(
    caseId: string,
  ): Promise<DocumentGenerationContext> {
    const caseData = await this.prismaService.case.findUnique({
      where: { id: caseId },
      include: {
        judge: {
          select: { id: true, fullName: true, title: true },
        },
        documents: {
          select: {
            id: true,
            originalName: true,
            documentType: true,
            extractedText: true,
            summary: true,
            keyPoints: true,
            uploadedAt: true,
          },
          orderBy: { uploadedAt: 'desc' },
        },
        generatedDocuments: {
          where: { isLatest: true },
          select: {
            id: true,
            documentType: true,
            title: true,
            status: true,
            createdAt: true,
            content: true,
          },
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    if (!caseData) {
      throw new NotFoundException(`Case with ID ${caseId} not found`);
    }

    // Parse parties information
    const parties = (caseData.parties as any) || {};
    const advocates = (caseData.advocates as any) || {};

    return {
      caseId: caseData.id,
      caseNumber: caseData.caseNumber,
      caseTitle: caseData.title,
      caseType: caseData.type,
      caseStatus: caseData.status,
      currentStage: this.determineCaseStage(caseData.status),

      plaintiffs: this.parseParties(parties.plaintiffs || [], 'PLAINTIFF'),
      defendants: this.parseParties(parties.defendants || [], 'DEFENDANT'),
      advocates: this.parseAdvocates(advocates),

      filingDate: caseData.filingDate,
      claimAmount: caseData.claimAmount
        ? parseFloat(caseData.claimAmount.toString())
        : undefined,
      currency: caseData.currency,
      facts: caseData.facts,
      legalIssues: Array.isArray(caseData.legalIssues)
        ? (caseData.legalIssues as string[])
        : [],

      jurisdiction: caseData.courtStation || 'Nairobi',
      courtLevel: this.determineCourtLevel(caseData.caseNumber),
      judgeId: caseData.judgeId,
      judgeName: caseData.judge?.fullName,

      documents: caseData.documents.map((doc) => ({
        id: doc.id,
        originalName: doc.originalName,
        documentType: doc.documentType,
        extractedText: doc.extractedText,
        summary: doc.summary,
        keyPoints: Array.isArray(doc.keyPoints)
          ? (doc.keyPoints as string[])
          : [],
        uploadedAt: doc.uploadedAt,
        isEvidence: this.isEvidenceDocument(doc.documentType),
      })),

      precedingDocuments: caseData.generatedDocuments.map((doc) => ({
        id: doc.id,
        documentType: doc.documentType,
        title: doc.title,
        status: doc.status,
        createdAt: doc.createdAt,
        summary: this.extractDocumentSummary(doc.content),
        keyDecisions: this.extractKeyDecisions(doc.content),
      })),

      isUrgent: caseData.isUrgent,
      nextHearingDate: caseData.nextHearingDate || undefined,
      rulingDeadline: caseData.rulingDeadline || undefined,
    };
  }

  /**
   * Generate document content using AI with Kenyan legal expertise
   */
  private async generateDocumentContent(
    context: DocumentGenerationContext,
    documentType: DocumentGenerationType,
    template: any,
    legalResearch: any,
    customPrompt?: string,
  ): Promise<any> {
    const prompt = this.buildGenerationPrompt(
      context,
      documentType,
      template,
      legalResearch,
      customPrompt,
    );

    const systemMessage = this.getSystemMessage(
      documentType,
      context.courtLevel,
    );

    const params: AIGenerationParams = {
      model: 'gpt-4o',
      temperature: 0.3, // Lower temperature for legal documents
      maxTokens: 4000,
      topP: 0.9,
      frequencyPenalty: 0.1,
      presencePenalty: 0.1,
    };

    const completion = await this.openai.chat.completions.create({
      model: params.model,
      messages: [
        { role: 'system', content: systemMessage },
        { role: 'user', content: prompt },
      ],
      temperature: params.temperature,
      max_tokens: params.maxTokens,
      top_p: params.topP,
      frequency_penalty: params.frequencyPenalty,
      presence_penalty: params.presencePenalty,
    });

    const content = completion.choices[0]?.message?.content;
    if (!content) {
      throw new Error('No content generated by AI');
    }

    // Parse the generated content
    const parsedContent = this.parseGeneratedContent(content, documentType);

    return {
      title: parsedContent.title,
      content: parsedContent.content,
      confidence: this.calculateConfidence(completion, parsedContent),
      citations: parsedContent.citations,
      precedents: [], // No auto-research - AI cites from its training data
      legalIssues: parsedContent.legalIssues,
      warnings: parsedContent.warnings,
      errors: parsedContent.errors,
      prompt,
      params,
    };
  }

  /**
   * Build comprehensive prompt for document generation
   */
  private buildGenerationPrompt(
    context: DocumentGenerationContext,
    documentType: DocumentGenerationType,
    _template: any,
    legalResearch: any,
    customPrompt?: string,
  ): string {
    const basePrompt = `
Generate a ${documentType.toLowerCase().replace('_', ' ')} for a Kenyan court case with the following details:

CASE INFORMATION:
- Case Number: ${context.caseNumber}
- Case Title: ${context.caseTitle}
- Case Type: ${context.caseType}
- Court Level: ${context.courtLevel}
- Jurisdiction: ${context.jurisdiction}
- Judge: ${context.judgeName || 'To be assigned'}

PARTIES:
Plaintiffs: ${context.plaintiffs.map((p) => p.name).join(', ')}
Defendants: ${context.defendants.map((p) => p.name).join(', ')}

CASE DETAILS:
- Filing Date: ${context.filingDate.toISOString().split('T')[0]}
- Claim Amount: ${context.claimAmount ? `KES ${context.claimAmount.toLocaleString()}` : 'Not specified'}
- Facts: ${context.facts || 'To be determined from documents'}
- Legal Issues: ${context.legalIssues.join('; ')}

RELEVANT DOCUMENTS:
${context.documents.map((doc) => `- ${doc.originalName} (${doc.documentType})`).join('\n')}

${
  legalResearch?.cases
    ? `
RELEVANT PRECEDENTS:
${legalResearch.cases
  .slice(0, 3)
  .map((c: any) => `- ${c.citation}: ${c.summary}`)
  .join('\n')}
`
    : ''
}

REQUIREMENTS:
1. Follow Kenyan legal formatting and citation standards
2. Use appropriate legal language and terminology
3. Include proper constitutional and statutory references
4. Apply correct burden of proof standards
5. Structure according to Kenyan court procedures
6. Include all required sections for this document type
7. Use both English and appropriate Swahili legal terms where customary

${customPrompt ? `ADDITIONAL INSTRUCTIONS: ${customPrompt}` : ''}

Generate the complete document in proper legal format with clear headings and structured content.
`;

    return basePrompt;
  }

  /**
   * Get system message for AI based on document type and court level
   */
  private getSystemMessage(
    documentType: DocumentGenerationType,
    courtLevel: string,
  ): string {
    // Special handling for custom document type
    if (documentType === DocumentGenerationType.CUSTOM) {
      return `You are a highly experienced Kenyan legal expert and document drafter with comprehensive knowledge of:
- Constitution of Kenya 2010
- All Kenyan statutes, regulations, and case law
- Civil and Criminal Procedure Rules
- Evidence Act
- Court hierarchy and procedures
- Legal document drafting standards
- All forms of legal documents (affidavits, memoranda, submissions, petitions, applications, etc.)

You are tasked with generating a custom legal document based on the user's specific requirements.

CRITICAL REQUIREMENTS:
1. Identify the most appropriate legal document format based on the user's request
2. Follow proper Kenyan legal citation formats and conventions
3. Use appropriate legal document structure (heading, parties, background, legal basis, prayers/orders)
4. Include relevant constitutional provisions where applicable
5. Reference applicable statutes, regulations, and case law
6. Apply proper legal reasoning and argumentation
7. Use professional legal language appropriate for Kenyan legal practice
8. Include proper formatting with clear sections and numbered paragraphs
9. Ensure compliance with relevant Kenyan legal procedures and standards
10. Provide complete, well-structured document that addresses the user's needs

The document must be production-ready but clearly marked as AI-generated draft requiring human review and verification.`;
    }

    return `You are a highly experienced Kenyan judge and legal scholar with expertise in:
- Constitution of Kenya 2010
- Kenyan statutes and case law
- Civil Procedure Rules
- Criminal Procedure Code
- Evidence Act
- Court hierarchy and procedures

You are generating a ${documentType.toLowerCase().replace('_', ' ')} for the ${courtLevel} court level.

CRITICAL REQUIREMENTS:
1. Follow proper Kenyan legal citation formats
2. Apply appropriate burden of proof (balance of probabilities for civil, beyond reasonable doubt for criminal)
3. Include relevant constitutional provisions (especially Article 50 - fair hearing)
4. Reference applicable statutes and regulations
5. Use precedents from superior courts in Kenya's hierarchy
6. Follow proper judicial reasoning structure (IRAC)
7. Include proper service requirements and procedural compliance
8. Respect the 30-day judgment delivery requirement where applicable
9. Use formal judicial language appropriate for Kenyan courts
10. Include proper formatting with numbered paragraphs and clear headings

The document must be production-ready but clearly marked as AI-generated draft requiring human review.`;
  }

  /**
   * Parse generated content and extract structured information
   */
  private parseGeneratedContent(
    content: string,
    documentType: DocumentGenerationType,
  ): any {
    // Extract title (usually the first line or heading)
    const lines = content.split('\n').filter((line) => line.trim());
    const title = this.extractTitle(lines, documentType);

    // Extract legal citations
    const citations = this.extractCitations(content);

    // Extract legal issues
    const legalIssues = this.extractLegalIssues(content);

    // Validate structure
    const warnings: string[] = [];
    const errors: string[] = [];

    if (content.length < 500) {
      warnings.push('Generated content appears to be quite short');
    }

    if (!this.hasRequiredSections(content, documentType)) {
      errors.push(`Missing required sections for ${documentType}`);
    }

    return {
      title,
      content,
      citations,
      legalIssues,
      warnings,
      errors,
    };
  }

  /**
   * Helper methods for parsing and validation
   */
  private extractTitle(
    lines: string[],
    documentType: DocumentGenerationType,
  ): string {
    // Look for patterns that indicate a title
    for (const line of lines.slice(0, 10)) {
      if (
        line.includes('JUDGMENT') ||
        line.includes('RULING') ||
        line.includes('ORDER')
      ) {
        return line.trim();
      }
    }

    // Fallback to document type
    return `${documentType.replace('_', ' ')} - ${new Date().toISOString().split('T')[0]}`;
  }

  private extractCitations(content: string): LegalCitation[] {
    const citations: LegalCitation[] = [];

    // Constitution citations
    const constitutionRegex =
      /Article\s+(\d+(?:\(\d+\))?)\s+of\s+the\s+Constitution/gi;
    let match: RegExpExecArray | null;
    while ((match = constitutionRegex.exec(content)) !== null) {
      citations.push({
        type: 'CONSTITUTION',
        citation: match[0],
        title: 'Constitution of Kenya 2010',
        source: 'Constitution of Kenya',
        relevantSections: [match[1]],
        context: this.getContextAroundMatch(content, match.index, 100),
        confidence: 0.95,
      });
    }

    // Case law citations
    const caseRegex =
      /([A-Z][a-z\s]+)\s+v\.?\s+([A-Z][a-z\s]+)(?:\s+\[?(\d{4})\]?)?/g;
    while ((match = caseRegex.exec(content)) !== null) {
      citations.push({
        type: 'CASE_LAW',
        citation: match[0],
        title: match[0],
        source: 'Kenya Law Reports',
        context: this.getContextAroundMatch(content, match.index, 100),
        confidence: 0.8,
      });
    }

    return citations;
  }

  private extractLegalIssues(content: string): string[] {
    const issues: string[] = [];

    // Look for numbered issues or common legal issue patterns
    const issuePatterns = [
      /(?:issue|question|matter)\s+(?:of|for)\s+determination:?\s*(.+)/gi,
      /(?:legal\s+)?issues?:?\s*\n\s*(?:\d+\.?\s*)?(.+)/gi,
    ];

    for (const pattern of issuePatterns) {
      let match: RegExpExecArray | null;
      while ((match = pattern.exec(content)) !== null) {
        const issue = match[1].trim();
        if (issue.length > 10 && !issues.includes(issue)) {
          issues.push(issue);
        }
      }
    }

    return issues.slice(0, 5); // Limit to 5 issues
  }

  private hasRequiredSections(
    content: string,
    documentType: DocumentGenerationType,
  ): boolean {
    const requiredSections: { [key in DocumentGenerationType]: string[] } = {
      [DocumentGenerationType.JUDGMENT_CIVIL]: [
        'INTRODUCTION',
        'ISSUES',
        'ANALYSIS',
        'DETERMINATION',
        'ORDERS',
      ],
      [DocumentGenerationType.JUDGMENT_CRIMINAL]: [
        'CHARGE',
        'EVIDENCE',
        'ANALYSIS',
        'VERDICT',
        'SENTENCE',
      ],
      [DocumentGenerationType.RULING_PRELIMINARY_OBJECTION]: [
        'OBJECTION',
        'SUBMISSIONS',
        'ANALYSIS',
        'DETERMINATION',
      ],
      [DocumentGenerationType.RULING_APPLICATION]: [
        'APPLICATION',
        'GROUNDS',
        'ANALYSIS',
        'DETERMINATION',
      ],
      [DocumentGenerationType.ORDER_PROCEDURAL]: ['BACKGROUND', 'ORDERS'],
      [DocumentGenerationType.ORDER_FINAL]: [
        'BACKGROUND',
        'DETERMINATION',
        'ORDERS',
      ],
      [DocumentGenerationType.ORDER_INTERIM]: [
        'APPLICATION',
        'URGENCY',
        'ORDERS',
      ],
      [DocumentGenerationType.DECREE]: ['JUDGMENT', 'ORDERS', 'COSTS'],
      [DocumentGenerationType.NOTICE]: ['NOTICE', 'REQUIREMENTS'],
      [DocumentGenerationType.DIRECTIVE]: ['DIRECTIVE', 'IMPLEMENTATION'],
      [DocumentGenerationType.CUSTOM]: [], // No strict requirements for custom documents
    };

    const required = requiredSections[documentType] || [];
    return required.every((section) =>
      content.toUpperCase().includes(section.toUpperCase()),
    );
  }

  private getContextAroundMatch(
    content: string,
    index: number,
    contextLength: number,
  ): string {
    const start = Math.max(0, index - contextLength);
    const end = Math.min(content.length, index + contextLength);
    return content.substring(start, end).trim();
  }

  /**
   * Additional helper methods
   */
  private calculateConfidence(_completion: any, parsedContent: any): number {
    let confidence = 0.8; // Base confidence

    // Adjust based on content quality
    if (parsedContent.content.length > 1000) confidence += 0.1;
    if (parsedContent.citations.length > 0) confidence += 0.05;
    if (parsedContent.legalIssues.length > 0) confidence += 0.05;
    if (parsedContent.errors.length === 0) confidence += 0.1;
    if (parsedContent.warnings.length === 0) confidence += 0.05;

    return Math.min(1.0, confidence);
  }

  private async addProcessingStep(
    steps: ProcessingStep[],
    stepName: string,
    description: string,
    processor: () => Promise<any>,
  ): Promise<ProcessingStep> {
    const startTime = new Date();
    let success = false;
    let data: any = null;
    const errors: string[] = [];

    try {
      data = await processor();
      success = true;
    } catch (error) {
      errors.push(error.message);
    }

    const endTime = new Date();
    const step: ProcessingStep = {
      step: stepName,
      description,
      startTime,
      endTime,
      duration: endTime.getTime() - startTime.getTime(),
      success,
      data,
      errors,
    };

    steps.push(step);
    return step;
  }

  // Additional utility methods continue...
  private determineCaseStage(status: CaseStatus): string {
    const stageMap: { [key in CaseStatus]: string } = {
      [CaseStatus.DRAFT]: 'FILING',
      [CaseStatus.PLAINT_FILED]: 'FILING',
      [CaseStatus.AWAITING_SERVICE]: 'SERVICE',
      [CaseStatus.SERVED]: 'SERVICE',
      [CaseStatus.SERVICE_DISPUTED]: 'SERVICE',
      [CaseStatus.AWAITING_RESPONSE]: 'DEFENCE',
      [CaseStatus.RESPONSE_OVERDUE]: 'DEFENCE',
      [CaseStatus.PRELIMINARY_OBJECTION_FILED]: 'PRELIMINARY_OBJECTIONS',
      [CaseStatus.OBJECTION_HEARING_SCHEDULED]: 'PRELIMINARY_OBJECTIONS',
      [CaseStatus.OBJECTION_UNDER_CONSIDERATION]: 'PRELIMINARY_OBJECTIONS',
      [CaseStatus.OBJECTION_UPHELD]: 'PRELIMINARY_OBJECTIONS',
      [CaseStatus.OBJECTION_DISMISSED]: 'PRELIMINARY_OBJECTIONS',
      [CaseStatus.DEFENCE_FILED]: 'DEFENCE',
      [CaseStatus.REPLY_FILED]: 'DEFENCE',
      [CaseStatus.PLEADINGS_CLOSED]: 'PRE_TRIAL',
      [CaseStatus.PRE_TRIAL_CONFERENCE]: 'PRE_TRIAL',
      [CaseStatus.DIRECTIONS_ISSUED]: 'PRE_TRIAL',
      [CaseStatus.WITNESS_STATEMENTS_FILED]: 'EVIDENCE',
      [CaseStatus.HEARING_SCHEDULED]: 'EVIDENCE',
      [CaseStatus.HEARING_IN_PROGRESS]: 'EVIDENCE',
      [CaseStatus.SUBMISSIONS_FILED]: 'SUBMISSIONS',
      [CaseStatus.JUDGMENT_RESERVED]: 'JUDGMENT',
      [CaseStatus.JUDGMENT_DELIVERED]: 'POST_JUDGMENT',
      [CaseStatus.DECREE_EXTRACTED]: 'POST_JUDGMENT',
      [CaseStatus.APPEALED]: 'APPEAL',
      [CaseStatus.APPEAL_PENDING]: 'APPEAL',
      [CaseStatus.APPEAL_DECIDED]: 'APPEAL',
      [CaseStatus.SATISFIED]: 'POST_JUDGMENT',
      [CaseStatus.EXECUTED]: 'POST_JUDGMENT',
      [CaseStatus.CLOSED]: 'POST_JUDGMENT',
      [CaseStatus.STRUCK_OUT]: 'POST_JUDGMENT',
      [CaseStatus.WITHDRAWN]: 'POST_JUDGMENT',
      [CaseStatus.SETTLED]: 'POST_JUDGMENT',
    };

    return stageMap[status] || 'UNKNOWN';
  }

  private determineCourtLevel(caseNumber: string): string {
    if (caseNumber.includes('SCCA') || caseNumber.includes('SCPE'))
      return 'SUPREME';
    if (caseNumber.includes('CA') || caseNumber.includes('CACA'))
      return 'APPEAL';
    if (caseNumber.includes('HCCC') || caseNumber.includes('HC'))
      return 'HIGH_COURT';
    return 'MAGISTRATE';
  }

  private parseParties(parties: any[], role: string): any[] {
    return (parties || []).map((party) => ({
      name: party.name || party,
      address: party.address,
      nationalId: party.nationalId,
      role,
      advocate: party.advocate,
      isCompany: party.isCompany || false,
      contactDetails: party.contactDetails || {},
    }));
  }

  private parseAdvocates(advocates: any): any[] {
    if (!advocates || typeof advocates !== 'object') return [];

    const advocateList = Array.isArray(advocates) ? advocates : [advocates];
    return advocateList.map((advocate) => ({
      name: advocate.name,
      firm: advocate.firm,
      lsn: advocate.lsn,
      email: advocate.email,
      phone: advocate.phone,
      role: advocate.role || 'Advocate',
      representing: advocate.representing || [],
    }));
  }

  private isEvidenceDocument(documentType: any): boolean {
    const evidenceTypes = [
      'DOCUMENTARY_EVIDENCE',
      'EXPERT_REPORT',
      'WITNESS_STATEMENT',
      'AFFIDAVIT',
      'REPLYING_AFFIDAVIT',
    ];
    return evidenceTypes.includes(documentType);
  }

  private extractDocumentSummary(content: string): string {
    // Extract first 200 characters as summary
    return (
      content.substring(0, 200).trim() + (content.length > 200 ? '...' : '')
    );
  }

  private extractKeyDecisions(content: string): string[] {
    // Simple extraction of decisions - could be enhanced
    const decisions: string[] = [];
    const lines = content.split('\n');

    for (const line of lines) {
      if (
        line.includes('ORDER') ||
        line.includes('DIRECT') ||
        line.includes('DETERMINE')
      ) {
        decisions.push(line.trim());
        if (decisions.length >= 3) break;
      }
    }

    return decisions;
  }

  // Placeholder methods for template, research, validation, and saving
  private async getDocumentTemplate(
    _documentType: DocumentGenerationType,
    _courtLevel: string,
    templateId?: string,
  ): Promise<any> {
    // Implementation will be in TemplateManagementService
    return { id: templateId, content: 'Default template' };
  }


  private async validateGeneratedContent(
    _content: any,
    _context: DocumentGenerationContext,
    _documentType: DocumentGenerationType,
  ): Promise<ValidationResult[]> {
    // Implementation will be in LegalStandardsService
    return [];
  }

  private async saveGeneratedDocument(data: any): Promise<any> {
    return await this.prismaService.generatedDocument.create({
      data: {
        documentType: data.documentType,
        title: data.title,
        content: data.content,
        status: DocumentGenerationStatus.GENERATED,
        caseId: data.caseId,
        templateId: data.templateId,
        triggerType: data.triggerType,
        triggerContext: data.triggerContext,
        aiModel: data.aiModel,
        prompt: data.prompt,
        confidence: data.confidence,
        generationTime: data.generationTime,
        citationsIncluded: data.citationsIncluded,
        precedentsUsed: data.precedentsUsed,
        legalIssues: data.legalIssues,
        generatedBy: data.generatedBy,
      },
    });
  }
}
