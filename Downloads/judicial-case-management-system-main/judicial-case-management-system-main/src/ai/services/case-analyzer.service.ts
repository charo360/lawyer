import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { OpenAI } from 'openai';
import { CaseType } from '@prisma/client';
import { KenyaLawResearchQueueService } from '../../queue/services/kenya-law-research-queue.service';
import { CasePostCreationQueueService } from '../../queue/services/case-post-creation-queue.service';
import { AssistantLifecycleService } from '../../case-chat/services/assistant-lifecycle.service';
import { DocumentsService } from '../../documents/documents.service';
import { DocumentProcessingGateway } from '../../documents/document-processing.gateway';

export interface CaseExtractionResult {
  // Document Classification
  documentType: string;
  confidence: number;

  // Case Identification
  caseNumber?: string;
  court?: string;
  jurisdiction?: string;

  // Parties Information
  plaintiffs?: Array<{
    name: string;
    address?: string;
    nationalId?: string;
    advocate?: string;
  }>;
  defendants?: Array<{
    name: string;
    address?: string;
    nationalId?: string;
    advocate?: string;
  }>;
  advocates?: Array<{
    name: string;
    firm?: string;
    lsn?: string;
    email?: string;
    phone?: string;
  }>;

  // Case Content
  causeOfAction?: string;
  factsInBrief?: string;
  reliefSought?: string[];
  claimAmount?: number;

  // Legal Analysis
  legalIssues?: string[];
  applicableLaws?: string[];
  precedentsCited?: string[];

  // Urgency Detection
  isUrgent: boolean;
  urgencyIndicators?: string[];
  urgencyReason?: string;

  // Processing Info
  extractionDate: Date;
  rawText: string;
}

export interface CaseUpdateSuggestion {
  field: string;
  action: string;
  currentValue: any;
  suggestedValue: any;
  newItems?: any[];
  reason: string;
  confidence: number;
}

export interface SuggestionGroup {
  extractionId: string;
  documentType: string | null;
  extractedAt: Date;
  suggestions: CaseUpdateSuggestion[];
}

export interface CaseUpdateSuggestions {
  caseId: string;
  caseNumber: string;
  title: string;
  totalSuggestions: number;
  suggestionGroups: SuggestionGroup[];
  message: string;
}

export interface ExtractionGroup {
  groupId: string;
  extractions: any[];
  confidence: number;
  commonCaseNumber?: string;
  commonParties: {
    plaintiffs: any[];
    defendants: any[];
  };
  suggestedCaseTitle: string;
  consolidatedData: CaseExtractionResult;
}

export interface BulkCaseCreationResult {
  success: boolean;
  message: string;
  caseId?: string;
  case?: any;
  groupsProcessed: number;
  extractionsProcessed: number;
  errors?: string[];
}

export interface CaseFromDocumentsResult {
  success: boolean;
  message: string;
  caseId?: string;
  case?: any;
  extractionsTotal: number;
  extractionsCompleted: number;
  extractionsPending: number;
  extractionsFailed: number;
  errors?: string[];
}

@Injectable()
export class CaseAnalyzerService {
  private readonly logger = new Logger(CaseAnalyzerService.name);
  private readonly openai: OpenAI;

  constructor(
    private readonly prismaService: PrismaService,
    private readonly kenyaLawResearchQueue: KenyaLawResearchQueueService,
    private readonly casePostCreationQueue: CasePostCreationQueueService,
    private readonly assistantLifecycleService: AssistantLifecycleService,
    private readonly documentsService: DocumentsService,
    private readonly documentProcessingGateway: DocumentProcessingGateway,
  ) {
    this.openai = new OpenAI({
      apiKey: process.env.OPENAI_API_KEY,
    });
  }

  async analyzeDocument(
    documentId: string,
    extractedText: string,
    originalName: string,
  ): Promise<CaseExtractionResult> {
    try {
      this.logger.log(`Starting AI analysis for document: ${documentId}`);

      // Determine document type first
      const { documentType, confidence: typeConfidence } =
        await this.classifyDocument(extractedText, originalName);

      // Get appropriate prompt for document type
      const prompt = this.getExtractionPrompt(documentType, extractedText);

      // Call OpenAI for extraction
      const completion = await this.openai.chat.completions.create({
        model: 'gpt-4o',
        messages: [
          {
            role: 'system',
            content:
              'You are a highly experienced Kenyan lawyer and legal scholar with expertise in civil procedure, constitutional law, and legal drafting. Analyze legal documents accurately according to Kenyan law and court procedures.',
          },
          {
            role: 'user',
            content: prompt,
          },
        ],
        temperature: 0.1,
        response_format: { type: 'json_object' },
      });

      // Parse the response
      const extractedData = JSON.parse(
        completion.choices[0].message.content || '{}',
      );

      // Create structured result
      const result: CaseExtractionResult = {
        documentType,
        confidence: extractedData.confidence || typeConfidence || 0.8,
        caseNumber: extractedData.case_number,
        court: extractedData.court,
        jurisdiction: extractedData.jurisdiction,
        plaintiffs: extractedData.plaintiffs || [],
        defendants: extractedData.defendants || [],
        advocates: extractedData.advocates || [],
        causeOfAction: extractedData.cause_of_action,
        factsInBrief: extractedData.facts_in_brief,
        reliefSought: extractedData.relief_sought || [],
        claimAmount: extractedData.claim_amount
          ? parseFloat(extractedData.claim_amount)
          : undefined,
        legalIssues: extractedData.legal_issues || [],
        applicableLaws: extractedData.applicable_laws || [],
        precedentsCited: extractedData.precedents_cited || [],
        isUrgent: extractedData.is_urgent || false,
        urgencyIndicators: extractedData.urgency_indicators || [],
        urgencyReason: extractedData.urgency_reason,
        extractionDate: new Date(),
        rawText: extractedText,
      };

      // Store extraction in database
      await this.storeExtraction(documentId, result);

      this.logger.log(`AI analysis completed for document: ${documentId}`, {
        documentType: result.documentType,
        confidence: result.confidence,
        isUrgent: result.isUrgent,
        partiesCount:
          (result.plaintiffs?.length || 0) + (result.defendants?.length || 0),
      });

      return result;
    } catch (error) {
      this.logger.error(
        `AI analysis failed for document: ${documentId}`,
        error.stack,
      );
      throw error;
    }
  }

  async classifyDocument(
    text: string,
    filename: string,
  ): Promise<{ documentType: string; confidence: number }> {
    try {
      const classificationPrompt = `
Analyze this legal document and identify its type based on Kenyan court procedures and legal practice.

Document filename: "${filename}"
Document content: "${text.substring(0, 3000)}"

Instructions:
- Carefully examine the document's content, structure, language patterns, and legal terminology
- Identify the specific type of document (e.g., "Plaint", "Affidavit", "Witness Statement", "Ruling", "Judgment")
- Be as specific and accurate as possible based on what you observe in the document
- Use standard Kenyan legal document naming conventions
- If the document is a specialized or uncommon type, provide its exact legal name
- Common document types include (but are not limited to):
  * Pleadings: Plaint, Statement of Defence, Reply, Preliminary Objection
  * Evidence: Affidavit, Witness Statement, Expert Report, Documentary Evidence
  * Applications: Certificate of Urgency, Ex Parte Application, Notice of Motion
  * Court Documents: Ruling, Judgment, Decree, Order, Directive
  * Service: Affidavit of Service, Notice of Service
  * Appeals: Notice of Appeal, Memorandum of Appeal
  * Administrative: Correspondence, Transcript, Case Summary

Analyze the document and return JSON with your classification:
{"document_type": "Specific Document Type Name", "confidence": 0.95, "reasoning": "Brief explanation of classification"}

Note: Do not limit yourself to the examples above. Identify what the document actually is based on its content.
      `;

      const completion = await this.openai.chat.completions.create({
        model: 'gpt-4o-mini',
        messages: [
          {
            role: 'system',
            content:
              'You are an experienced Kenyan legal expert specializing in document classification. Analyze documents carefully based on their content, structure, and legal terminology to accurately identify their type. Be specific and precise in your classification.',
          },
          {
            role: 'user',
            content: classificationPrompt,
          },
        ],
        temperature: 0.1,
        max_tokens: 500,
        response_format: { type: 'json_object' },
      });

      const classification = JSON.parse(
        completion.choices[0].message.content || '{}',
      );

      this.logger.log('Document classified', {
        filename,
        documentType: classification.document_type,
        confidence: classification.confidence,
        reasoning: classification.reasoning,
      });

      return {
        documentType: classification.document_type || 'Other',
        confidence: classification.confidence || 0.5,
      };
    } catch (error) {
      this.logger.warn(
        `Document classification failed, defaulting to Other`,
        error.message,
      );
      return {
        documentType: 'Other',
        confidence: 0.0,
      };
    }
  }

  private getExtractionPrompt(
    documentType: string,
    text: string,
  ): string {
    const basePrompt = `
Analyze this Kenyan legal document and extract structured information.

Document Type: ${documentType}
Document Content:
"""
${text}
"""

Extract the following information in JSON format:
    `;

    // Normalize document type for comparison (case-insensitive, handle variations)
    const normalizedType = documentType.toUpperCase().replace(/\s+/g, '_');

    switch (normalizedType) {
      case 'PLAINT':
        return (
          basePrompt +
          `
{
  "confidence": 0.95,
  "case_number": "Extract case number if present",
  "court": "Which court (High Court, Magistrate, etc.)",
  "jurisdiction": "Legal basis for jurisdiction",
  "plaintiffs": [
    {
      "name": "Full name of plaintiff",
      "address": "Address if provided",
      "national_id": "ID number if provided", 
      "advocate": "Legal representative"
    }
  ],
  "defendants": [
    {
      "name": "Full name of defendant",
      "address": "Address if provided",
      "national_id": "ID number if provided",
      "advocate": "Legal representative"
    }
  ],
  "advocates": [
    {
      "name": "Advocate name",
      "firm": "Law firm",
      "lsn": "Law Society of Kenya number",
      "email": "Email address",
      "phone": "Phone number"
    }
  ],
  "cause_of_action": "Nature of the legal claim",
  "facts_in_brief": "Summary of key facts",
  "relief_sought": ["List of prayers/relief requested"],
  "claim_amount": "Monetary claim if any (number only)",
  "legal_issues": ["Key legal questions raised"],
  "applicable_laws": ["Relevant statutes, regulations"],
  "precedents_cited": ["Case law references"],
  "is_urgent": false,
  "urgency_indicators": ["Factors suggesting urgency"],
  "urgency_reason": "Why this case is urgent"
}`
        );

      case 'STATEMENT_OF_DEFENCE':
        return (
          basePrompt +
          `
{
  "confidence": 0.95,
  "case_number": "Extract case number",
  "defendants": [
    {
      "name": "Defendant name",
      "address": "Address",
      "advocate": "Legal representative"
    }
  ],
  "advocates": [
    {
      "name": "Defense advocate",
      "firm": "Law firm", 
      "lsn": "LSK number"
    }
  ],
  "facts_in_brief": "Defendant's version of facts",
  "legal_issues": ["Defense arguments"],
  "applicable_laws": ["Laws cited in defense"],
  "precedents_cited": ["Supporting case law"],
  "is_urgent": false
}`
        );

      case 'PRELIMINARY_OBJECTION':
        return (
          basePrompt +
          `
{
  "confidence": 0.95,
  "case_number": "Extract case number",
  "objection_grounds": ["Legal grounds for objection"],
  "legal_issues": ["Procedural issues raised"],
  "applicable_laws": ["Civil Procedure Rules cited"],
  "precedents_cited": ["Supporting authorities"],
  "is_urgent": true,
  "urgency_reason": "Preliminary objections require immediate hearing"
}`
        );

      case 'CERTIFICATE_OF_URGENCY':
        return (
          basePrompt +
          `
{
  "confidence": 0.95,
  "case_number": "Extract case number",
  "urgency_reason": "Detailed reason for urgency",
  "urgency_indicators": ["Specific factors requiring expedited hearing"],
  "relief_sought": ["What urgent relief is requested"],
  "is_urgent": true
}`
        );

      default:
        return (
          basePrompt +
          `
{
  "confidence": 0.8,
  "case_number": "Extract case number if present",
  "facts_in_brief": "Summary of document content",
  "legal_issues": ["Legal matters discussed"],
  "applicable_laws": ["Laws mentioned"],
  "is_urgent": false
}`
        );
    }
  }

  private async storeExtraction(
    documentId: string,
    result: CaseExtractionResult,
  ): Promise<void> {
    try {
      // Check if an extraction already exists for this document
      const existingExtraction =
        await this.prismaService.caseExtraction.findFirst({
          where: {
            documentId,
            extractionStatus: 'PENDING',
          },
        });

      let extraction;
      if (existingExtraction) {
        // Update the existing pending extraction with AI results
        extraction = await this.prismaService.caseExtraction.update({
          where: {
            id: existingExtraction.id,
          },
          data: {
            rawText: result.rawText,
            documentClassification: result.documentType,
            confidenceScore: result.confidence,
            extractedCaseNumber: result.caseNumber,
            court: result.court,
            jurisdiction: result.jurisdiction,
            plaintiffs: result.plaintiffs || [],
            defendants: result.defendants || [],
            advocates: result.advocates || [],
            causeOfAction: result.causeOfAction,
            factsInBrief: result.factsInBrief,
            reliefSought: result.reliefSought || [],
            claimAmount: result.claimAmount,
            legalIssues: result.legalIssues || [],
            applicableLaws: result.applicableLaws || [],
            precedentsCited: result.precedentsCited || [],
            isUrgent: result.isUrgent,
            urgencyIndicators: result.urgencyIndicators || [],
            urgencyReason: result.urgencyReason,
            extractionStatus: 'COMPLETED',
            extractedAt: result.extractionDate,
          },
          include: {
            sourceDocument: true,
          },
        });
        this.logger.log(
          `Updated existing extraction ${existingExtraction.id} for document ${documentId}`,
        );
      } else {
        // Create a new extraction if none exists (backward compatibility)
        extraction = await this.prismaService.caseExtraction.create({
          data: {
            documentId,
            rawText: result.rawText,
            documentClassification: result.documentType,
            confidenceScore: result.confidence,
            extractedCaseNumber: result.caseNumber,
            court: result.court,
            jurisdiction: result.jurisdiction,
            plaintiffs: result.plaintiffs || [],
            defendants: result.defendants || [],
            advocates: result.advocates || [],
            causeOfAction: result.causeOfAction,
            factsInBrief: result.factsInBrief,
            reliefSought: result.reliefSought || [],
            claimAmount: result.claimAmount,
            legalIssues: result.legalIssues || [],
            applicableLaws: result.applicableLaws || [],
            precedentsCited: result.precedentsCited || [],
            isUrgent: result.isUrgent,
            urgencyIndicators: result.urgencyIndicators || [],
            urgencyReason: result.urgencyReason,
            extractionStatus: 'COMPLETED',
            extractedAt: result.extractionDate,
          },
          include: {
            sourceDocument: true,
          },
        });
        this.logger.log(
          `Created new extraction for document ${documentId} (backward compatibility)`,
        );
      }

      // Check if document belongs to an existing case
      if (extraction.sourceDocument.caseId) {
        this.logger.log(
          `Document belongs to existing case ${extraction.sourceDocument.caseId}, generating case update suggestions`,
        );

        // Generate case update suggestions from this new document analysis
        await this.generateCaseUpdateSuggestions(
          extraction.sourceDocument.caseId,
          extraction.id,
          result,
        );
      }

      // Update the document's documentType field with AI-detected type
      const suggestedCategory = this.suggestDocumentCategory(result.documentType);
      await this.prismaService.document.update({
        where: { id: documentId },
        data: {
          documentType: result.documentType,
          category: suggestedCategory,
        },
      });

      this.logger.log(
        `Updated document ${documentId} type from AI analysis: ${result.documentType} (category: ${suggestedCategory})`,
      );

      // Emit WebSocket event for real-time UI update
      this.documentProcessingGateway.emitDocumentTypeDetected(
        documentId,
        result.documentType,
        suggestedCategory,
        result.confidence,
      );

      this.logger.log(
        `Case extraction stored in database for document: ${documentId}`,
      );
    } catch (error) {
      this.logger.error(
        `Failed to store case extraction for document: ${documentId}`,
        error.stack,
      );
      throw error;
    }
  }

  async createCaseFromExtraction(
    extractionId: string,
    createdById: string,
  ): Promise<string> {
    try {
      const extraction = await this.prismaService.caseExtraction.findUnique({
        where: { id: extractionId },
        include: { sourceDocument: true },
      });

      if (!extraction) {
        throw new Error('Case extraction not found');
      }

      if (extraction.caseCreated) {
        throw new Error('Case already created from this extraction');
      }

      // Generate case number if not extracted or use extracted case number
      let caseNumber = extraction.extractedCaseNumber;

      // If no case number was extracted, generate a new one
      if (!caseNumber) {
        caseNumber = await this.generateCaseNumber(extraction.court || 'HCCC');
      } else {
        // If we have an extracted case number, check if it already exists
        const existingCase = await this.prismaService.case.findUnique({
          where: { caseNumber },
        });

        if (existingCase) {
          this.logger.warn(
            `Extracted case number ${caseNumber} already exists, generating new one`,
          );
          caseNumber = await this.generateCaseNumber(
            extraction.court || 'HCCC',
          );
        }
      }

      // Create case with extracted data
      const filingDate = new Date();
      const rulingDeadline = new Date();
      rulingDeadline.setDate(filingDate.getDate() + 90); // Default 90 days

      // Attempt to create the case with retry logic for unique constraint violations
      let newCase: any;
      let createAttempts = 0;
      const maxCreateAttempts = 3;

      while (createAttempts < maxCreateAttempts) {
        try {
          newCase = await this.prismaService.case.create({
            data: {
              caseNumber,
              title: this.generateCaseTitle(extraction),
              type: this.determineCaseType(extraction),
              status: 'DRAFT',
              priority: extraction.isUrgent ? 'HIGH' : 'NORMAL',
              description: extraction.factsInBrief,
              summary: extraction.causeOfAction,
              facts: extraction.factsInBrief,
              legalIssues: extraction.legalIssues || [],
              parties: {
                plaintiffs: extraction.plaintiffs || [],
                defendants: extraction.defendants || [],
              },
              advocates: extraction.advocates || [],
              claimAmount: extraction.claimAmount,
              currency: 'KES',
              filingDate,
              rulingDeadline,
              isUrgent: extraction.isUrgent,
              confidentialityLevel: 'PUBLIC',
              progressPercent: 0,
              createdBy: createdById,
            },
          });

          this.logger.log(
            `Case created successfully with number: ${caseNumber}`,
          );

          // Skip assistant creation - it will be handled by background job queue
          this.logger.log(
            `Case ${newCase.id} created. Assistant and vector store setup will be handled by background processing.`,
          );

          break; // Success, exit the loop
        } catch (error) {
          if (
            error.code === 'P2002' &&
            error.meta?.target?.includes('caseNumber')
          ) {
            // Unique constraint violation on case number
            createAttempts++;
            this.logger.warn(
              `Case number ${caseNumber} collision on attempt ${createAttempts}, regenerating...`,
            );

            if (createAttempts >= maxCreateAttempts) {
              throw new Error(
                `Failed to create case after ${maxCreateAttempts} attempts due to case number collisions`,
              );
            }

            // Generate a new case number and try again
            caseNumber = await this.generateCaseNumber(
              extraction.court || 'HCCC',
            );
          } else {
            // Some other error, rethrow it
            throw error;
          }
        }
      }

      // Link the source document to the newly created case and add to vector store
      if (extraction.sourceDocument) {
        // Use DocumentsService to properly assign document to case (includes vector store integration)
        await this.documentsService.assignDocumentToCaseSystem(
          extraction.sourceDocument.id,
          newCase.id,
        );

        this.logger.log(
          `Source document ${extraction.sourceDocument.id} linked to case ${newCase.id} and added to vector store`,
        );
      }

      // Update extraction record
      await this.prismaService.caseExtraction.update({
        where: { id: extractionId },
        data: {
          caseCreated: true,
          caseId: newCase.id,
          createdCaseId: newCase.id,
        },
      });

      this.logger.log(
        `Case created from extraction: ${extractionId} -> ${newCase.id}`,
      );

      // Trigger Kenya Law auto-research for the newly created case
      try {
        await this.kenyaLawResearchQueue.queueResearchJob(newCase.id, {
          priority: extraction.isUrgent ? 1 : 3, // Higher priority for urgent cases
        });
        this.logger.log(`Queued Kenya Law research for case: ${newCase.id}`);
      } catch (error) {
        // Don't fail case creation if research queue fails
        this.logger.warn(
          `Failed to queue research for case ${newCase.id}:`,
          error,
        );
      }

      return newCase.id;
    } catch (error) {
      this.logger.error(
        `Failed to create case from extraction: ${extractionId}`,
        error.stack,
      );
      throw error;
    }
  }

  private generateCaseTitle(extraction: any): string {
    const plaintiffs = extraction.plaintiffs || [];
    const defendants = extraction.defendants || [];

    if (plaintiffs.length > 0 && defendants.length > 0) {
      const plaintiff = plaintiffs[0].name;
      const defendant = defendants[0].name;
      return `${plaintiff} v. ${defendant}${defendants.length > 1 ? ' & Others' : ''}`;
    }

    return extraction.causeOfAction || 'Legal Matter';
  }

  private determineCaseType(extraction: any): CaseType {
    const causeOfAction = (extraction.causeOfAction || '').toLowerCase();
    const facts = (extraction.factsInBrief || '').toLowerCase();
    const combined = `${causeOfAction} ${facts}`;

    if (
      combined.includes('contract') ||
      combined.includes('commercial') ||
      combined.includes('business')
    ) {
      return CaseType.COMMERCIAL;
    }
    if (
      combined.includes('land') ||
      combined.includes('property') ||
      combined.includes('environment')
    ) {
      return CaseType.LAND;
    }
    if (
      combined.includes('marriage') ||
      combined.includes('family') ||
      combined.includes('divorce')
    ) {
      return CaseType.FAMILY;
    }
    if (
      combined.includes('succession') ||
      combined.includes('estate') ||
      combined.includes('inheritance')
    ) {
      return CaseType.SUCCESSION;
    }
    if (
      combined.includes('constitutional') ||
      combined.includes('rights') ||
      combined.includes('fundamental')
    ) {
      return CaseType.CONSTITUTIONAL;
    }
    if (
      combined.includes('employment') ||
      combined.includes('labour') ||
      combined.includes('worker')
    ) {
      return CaseType.EMPLOYMENT;
    }

    return CaseType.CIVIL;
  }

  private async generateCaseNumber(courtPrefix: string): Promise<string> {
    const year = new Date().getFullYear();

    // Try to generate a unique case number with retry logic
    let attempts = 0;
    const maxAttempts = 10;

    while (attempts < maxAttempts) {
      try {
        // Get the current count for this year and court
        const count = await this.prismaService.case.count({
          where: {
            caseNumber: {
              startsWith: `${courtPrefix}/`,
              endsWith: `/${year}`,
            },
          },
        });

        const proposedCaseNumber = `${courtPrefix}/${String(count + 1 + attempts).padStart(3, '0')}/${year}`;

        // Check if this case number already exists
        const existingCase = await this.prismaService.case.findUnique({
          where: {
            caseNumber: proposedCaseNumber,
          },
        });

        if (!existingCase) {
          this.logger.log(
            `Generated unique case number: ${proposedCaseNumber}`,
          );
          return proposedCaseNumber;
        }

        attempts++;
        this.logger.warn(
          `Case number ${proposedCaseNumber} already exists, trying again...`,
        );
      } catch (error) {
        this.logger.error(
          `Error generating case number, attempt ${attempts + 1}:`,
          error.message,
        );
        attempts++;

        // Wait a bit before retrying to avoid race conditions
        await new Promise((resolve) => setTimeout(resolve, 100 * attempts));
      }
    }

    // If we couldn't generate a unique number, add timestamp as suffix
    const timestamp = Date.now().toString().slice(-4);
    const fallbackCaseNumber = `${courtPrefix}/999${timestamp}/${year}`;

    this.logger.warn(
      `Using fallback case number after ${maxAttempts} attempts: ${fallbackCaseNumber}`,
    );
    return fallbackCaseNumber;
  }

  /**
   * Get case update suggestions for a case based on recent document extractions
   */
  async getCaseUpdateSuggestions(
    caseId: string,
  ): Promise<CaseUpdateSuggestions> {
    try {
      this.logger.log(`Getting case update suggestions for case: ${caseId}`);

      // Get existing case data
      const existingCase = await this.prismaService.case.findUnique({
        where: { id: caseId },
      });

      if (!existingCase) {
        throw new Error(`Case not found: ${caseId}`);
      }

      // Get recent extractions for this case (from last 7 days)
      const recentExtractions =
        await this.prismaService.caseExtraction.findMany({
          where: {
            caseId: caseId,
            extractedAt: {
              gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000), // Last 7 days
            },
          },
          orderBy: { extractedAt: 'desc' },
          take: 10, // Get last 10 extractions
        });

      if (recentExtractions.length === 0) {
        return {
          caseId,
          caseNumber: existingCase.caseNumber,
          title: existingCase.title,
          totalSuggestions: 0,
          suggestionGroups: [],
          message: 'No recent document analyses found for this case',
        };
      }

      // Generate suggestions based on recent extractions
      const allSuggestions: SuggestionGroup[] = [];

      for (const extraction of recentExtractions) {
        const extractionResult: CaseExtractionResult = {
          documentType: extraction.documentClassification as any,
          confidence: extraction.confidenceScore ?? 0.5,
          caseNumber: extraction.extractedCaseNumber ?? undefined,
          court: extraction.court ?? undefined,
          jurisdiction: extraction.jurisdiction ?? undefined,
          plaintiffs: extraction.plaintiffs as any[],
          defendants: extraction.defendants as any[],
          advocates: extraction.advocates as any[],
          causeOfAction: extraction.causeOfAction ?? undefined,
          factsInBrief: extraction.factsInBrief ?? undefined,
          reliefSought: extraction.reliefSought as any[],
          claimAmount: extraction.claimAmount
            ? Number(extraction.claimAmount)
            : undefined,
          legalIssues: extraction.legalIssues as any[],
          applicableLaws: extraction.applicableLaws as any[],
          precedentsCited: extraction.precedentsCited as any[],
          isUrgent: extraction.isUrgent,
          urgencyIndicators: extraction.urgencyIndicators as any[],
          urgencyReason: extraction.urgencyReason ?? undefined,
          extractionDate: extraction.extractedAt,
          rawText: extraction.rawText ?? '',
        };

        const suggestions = await this.compareCaseData(
          existingCase,
          extractionResult,
        );
        if (suggestions.length > 0) {
          allSuggestions.push({
            extractionId: extraction.id,
            documentType: extraction.documentClassification,
            extractedAt: extraction.extractedAt,
            suggestions,
          });
        }
      }

      return {
        caseId,
        caseNumber: existingCase.caseNumber,
        title: existingCase.title,
        totalSuggestions: allSuggestions.reduce(
          (total, group) => total + group.suggestions.length,
          0,
        ),
        suggestionGroups: allSuggestions,
        message:
          allSuggestions.length > 0
            ? `Found ${allSuggestions.length} document(s) with update suggestions`
            : 'No case updates needed based on recent document analyses',
      };
    } catch (error) {
      this.logger.error(
        `Failed to get case update suggestions for case: ${caseId}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Generate case update suggestions based on new document analysis
   */
  private async generateCaseUpdateSuggestions(
    caseId: string,
    extractionId: string,
    newExtraction: CaseExtractionResult,
  ): Promise<void> {
    try {
      this.logger.log(`Generating case update suggestions for case: ${caseId}`);

      // Get existing case data
      const existingCase = await this.prismaService.case.findUnique({
        where: { id: caseId },
        include: {
          documents: true,
        },
      });

      if (!existingCase) {
        this.logger.warn(`Case not found for update suggestions: ${caseId}`);
        return;
      }

      // Compare new extraction with existing case data and generate suggestions
      const suggestions = await this.compareCaseData(
        existingCase,
        newExtraction,
      );

      if (suggestions.length === 0) {
        this.logger.log(`No case updates suggested for case: ${caseId}`);
        return;
      }

      // For now, just log the suggestions - we'll create an endpoint to retrieve them on-demand
      // In the future, we can add a dedicated table for storing suggestions

      this.logger.log(
        `Case update suggestions stored for case: ${caseId} (${suggestions.length} suggestions)`,
      );
    } catch (error) {
      this.logger.error(
        `Failed to generate case update suggestions for case: ${caseId}`,
        error.stack,
      );
    }
  }

  /**
   * Compare existing case data with new extraction and suggest updates
   */
  private async compareCaseData(
    existingCase: any,
    newExtraction: CaseExtractionResult,
  ): Promise<CaseUpdateSuggestion[]> {
    const suggestions: CaseUpdateSuggestion[] = [];

    // Compare legal issues
    if (newExtraction.legalIssues && newExtraction.legalIssues.length > 0) {
      const existingIssues = existingCase.legalIssues || [];
      const newIssues = newExtraction.legalIssues.filter(
        (issue) =>
          !existingIssues.some(
            (existing) =>
              existing.toLowerCase().includes(issue.toLowerCase()) ||
              issue.toLowerCase().includes(existing.toLowerCase()),
          ),
      );

      if (newIssues.length > 0) {
        suggestions.push({
          field: 'legalIssues',
          action: 'ADD',
          currentValue: existingIssues,
          suggestedValue: [...existingIssues, ...newIssues],
          newItems: newIssues,
          reason: `New legal issues identified in ${newExtraction.documentType}`,
          confidence: newExtraction.confidence,
        });
      }
    }

    // Compare parties (defendants/advocates)
    if (newExtraction.defendants && newExtraction.defendants.length > 0) {
      const existingDefendants = existingCase.parties?.defendants || [];
      const newDefendants = newExtraction.defendants.filter(
        (newDef) =>
          !existingDefendants.some(
            (existing) =>
              existing.name.toLowerCase() === newDef.name.toLowerCase(),
          ),
      );

      if (newDefendants.length > 0) {
        suggestions.push({
          field: 'parties.defendants',
          action: 'ADD',
          currentValue: existingDefendants,
          suggestedValue: [...existingDefendants, ...newDefendants],
          newItems: newDefendants,
          reason: `New defendants mentioned in ${newExtraction.documentType}`,
          confidence: newExtraction.confidence,
        });
      }
    }

    // Compare advocates
    if (newExtraction.advocates && newExtraction.advocates.length > 0) {
      const existingAdvocates = existingCase.advocates || [];
      const newAdvocates = newExtraction.advocates.filter(
        (newAdv) =>
          !existingAdvocates.some(
            (existing) =>
              existing.name?.toLowerCase() === newAdv.name?.toLowerCase(),
          ),
      );

      if (newAdvocates.length > 0) {
        suggestions.push({
          field: 'advocates',
          action: 'ADD',
          currentValue: existingAdvocates,
          suggestedValue: [...existingAdvocates, ...newAdvocates],
          newItems: newAdvocates,
          reason: `New advocates identified in ${newExtraction.documentType}`,
          confidence: newExtraction.confidence,
        });
      }
    }

    // Compare facts (append new facts from document)
    if (
      newExtraction.factsInBrief &&
      newExtraction.factsInBrief.trim().length > 100
    ) {
      const existingFacts = existingCase.facts || '';
      if (
        !existingFacts
          .toLowerCase()
          .includes(newExtraction.factsInBrief.toLowerCase().substring(0, 100))
      ) {
        suggestions.push({
          field: 'facts',
          action: 'APPEND',
          currentValue: existingFacts,
          suggestedValue:
            existingFacts +
            (existingFacts
              ? '\n\nAdditional facts from ' +
                newExtraction.documentType +
                ':\n'
              : '') +
            newExtraction.factsInBrief,
          newItems: [newExtraction.factsInBrief],
          reason: `Additional facts provided in ${newExtraction.documentType}`,
          confidence: newExtraction.confidence,
        });
      }
    }

    // Check urgency updates
    if (newExtraction.isUrgent && !existingCase.isUrgent) {
      suggestions.push({
        field: 'isUrgent',
        action: 'UPDATE',
        currentValue: existingCase.isUrgent,
        suggestedValue: true,
        newItems: [newExtraction.urgencyReason],
        reason: `Document indicates urgency: ${newExtraction.urgencyReason}`,
        confidence: newExtraction.confidence,
      });
    }

    // Compare claim amount (if higher than existing)
    if (
      newExtraction.claimAmount &&
      (!existingCase.claimAmount ||
        newExtraction.claimAmount > existingCase.claimAmount)
    ) {
      suggestions.push({
        field: 'claimAmount',
        action: 'UPDATE',
        currentValue: existingCase.claimAmount,
        suggestedValue: newExtraction.claimAmount,
        reason: `Updated claim amount found in ${newExtraction.documentType}`,
        confidence: newExtraction.confidence,
      });
    }

    return suggestions;
  }

  /**
   * Group related extractions based on case number, parties, and content similarity
   */
  async groupRelatedExtractions(
    extractionIds: string[],
  ): Promise<ExtractionGroup[]> {
    try {
      this.logger.log(`Grouping ${extractionIds.length} extractions`);

      // Get all extractions
      const extractions = await this.prismaService.caseExtraction.findMany({
        where: {
          id: { in: extractionIds },
          extractionStatus: 'COMPLETED',
          caseCreated: false, // Only group extractions that haven't created cases yet
        },
        include: {
          sourceDocument: {
            select: {
              id: true,
              originalName: true,
              documentType: true,
            },
          },
        },
      });

      if (extractions.length === 0) {
        return [];
      }

      const groups: ExtractionGroup[] = [];
      const processedIds = new Set<string>();

      for (const extraction of extractions) {
        if (processedIds.has(extraction.id)) {
          continue;
        }

        // Find all extractions that should be grouped with this one
        const relatedExtractions = [extraction];
        processedIds.add(extraction.id);

        for (const otherExtraction of extractions) {
          if (
            processedIds.has(otherExtraction.id) ||
            extraction.id === otherExtraction.id
          ) {
            continue;
          }

          const similarity = this.calculateExtractionSimilarity(
            extraction,
            otherExtraction,
          );

          // Group if similarity is high enough
          if (similarity >= 0.7) {
            relatedExtractions.push(otherExtraction);
            processedIds.add(otherExtraction.id);
            this.logger.log(
              `Grouped extraction ${otherExtraction.id} with ${extraction.id} (similarity: ${similarity.toFixed(2)})`,
            );
          }
        }

        // Create consolidated data for this group
        const consolidatedData =
          this.consolidateExtractions(relatedExtractions);

        // Create group
        const group: ExtractionGroup = {
          groupId: this.generateGroupId(relatedExtractions),
          extractions: relatedExtractions,
          confidence: this.calculateGroupConfidence(relatedExtractions),
          commonCaseNumber: consolidatedData.caseNumber,
          commonParties: {
            plaintiffs: consolidatedData.plaintiffs || [],
            defendants: consolidatedData.defendants || [],
          },
          suggestedCaseTitle: this.generateCaseTitle(consolidatedData),
          consolidatedData,
        };

        groups.push(group);
      }

      this.logger.log(`Created ${groups.length} extraction groups`);
      return groups;
    } catch (error) {
      this.logger.error('Failed to group extractions', error.stack);
      throw error;
    }
  }

  /**
   * Calculate similarity between two extractions
   */
  private calculateExtractionSimilarity(
    extraction1: any,
    extraction2: any,
  ): number {
    let similarity = 0;
    let factors = 0;

    // Case number similarity (highest weight)
    if (extraction1.extractedCaseNumber && extraction2.extractedCaseNumber) {
      factors += 3;
      if (extraction1.extractedCaseNumber === extraction2.extractedCaseNumber) {
        similarity += 3;
      }
    }

    // Party names similarity
    const parties1 = [
      ...(extraction1.plaintiffs || []),
      ...(extraction1.defendants || []),
    ];
    const parties2 = [
      ...(extraction2.plaintiffs || []),
      ...(extraction2.defendants || []),
    ];

    if (parties1.length > 0 && parties2.length > 0) {
      factors += 2;
      const commonParties = this.findCommonParties(parties1, parties2);
      if (commonParties.length > 0) {
        similarity +=
          2 *
          (commonParties.length / Math.max(parties1.length, parties2.length));
      }
    }

    // Court similarity
    if (extraction1.court && extraction2.court) {
      factors += 1;
      if (extraction1.court === extraction2.court) {
        similarity += 1;
      }
    }

    // Cause of action similarity (text similarity)
    if (extraction1.causeOfAction && extraction2.causeOfAction) {
      factors += 1;
      const textSimilarity = this.calculateTextSimilarity(
        extraction1.causeOfAction,
        extraction2.causeOfAction,
      );
      similarity += textSimilarity;
    }

    return factors > 0 ? similarity / factors : 0;
  }

  /**
   * Find common parties between two party lists
   */
  private findCommonParties(parties1: any[], parties2: any[]): any[] {
    const common: any[] = [];
    for (const party1 of parties1) {
      for (const party2 of parties2) {
        if (
          party1.name &&
          party2.name &&
          (party1.name.toLowerCase().includes(party2.name.toLowerCase()) ||
            party2.name.toLowerCase().includes(party1.name.toLowerCase()))
        ) {
          common.push(party1);
          break;
        }
      }
    }
    return common;
  }

  /**
   * Calculate text similarity using simple word overlap
   */
  private calculateTextSimilarity(text1: string, text2: string): number {
    const words1 = text1.toLowerCase().split(/\s+/);
    const words2 = text2.toLowerCase().split(/\s+/);

    const commonWords = words1.filter(
      (word) => word.length > 3 && words2.includes(word),
    );

    return commonWords.length / Math.max(words1.length, words2.length);
  }

  /**
   * Consolidate multiple extractions into one master extraction
   */
  private consolidateExtractions(extractions: any[]): CaseExtractionResult {
    if (extractions.length === 1) {
      return this.extractionToResult(extractions[0]);
    }

    // Find the most comprehensive extraction (highest confidence + most data)
    const masterExtraction = extractions.reduce((best, current) => {
      const bestScore =
        (best.confidenceScore || 0) + this.countExtractionData(best);
      const currentScore =
        (current.confidenceScore || 0) + this.countExtractionData(current);
      return currentScore > bestScore ? current : best;
    });

    // Start with master extraction data
    const consolidated = this.extractionToResult(masterExtraction);

    // Merge data from other extractions
    for (const extraction of extractions) {
      if (extraction.id === masterExtraction.id) continue;

      // Merge parties (avoiding duplicates)
      if (extraction.plaintiffs) {
        consolidated.plaintiffs = this.mergeParties(
          consolidated.plaintiffs || [],
          extraction.plaintiffs,
        );
      }
      if (extraction.defendants) {
        consolidated.defendants = this.mergeParties(
          consolidated.defendants || [],
          extraction.defendants,
        );
      }
      if (extraction.advocates) {
        consolidated.advocates = this.mergeAdvocates(
          consolidated.advocates || [],
          extraction.advocates,
        );
      }

      // Merge legal issues
      if (extraction.legalIssues) {
        consolidated.legalIssues = this.mergeArrays(
          consolidated.legalIssues || [],
          extraction.legalIssues,
        );
      }

      // Merge applicable laws
      if (extraction.applicableLaws) {
        consolidated.applicableLaws = this.mergeArrays(
          consolidated.applicableLaws || [],
          extraction.applicableLaws,
        );
      }

      // Use higher claim amount if available
      if (
        extraction.claimAmount &&
        (!consolidated.claimAmount ||
          extraction.claimAmount > consolidated.claimAmount)
      ) {
        consolidated.claimAmount = extraction.claimAmount;
      }

      // Combine facts
      if (
        extraction.factsInBrief &&
        extraction.factsInBrief !== consolidated.factsInBrief
      ) {
        consolidated.factsInBrief = consolidated.factsInBrief
          ? `${consolidated.factsInBrief}\n\nAdditional facts from ${extraction.sourceDocument?.originalName}:\n${extraction.factsInBrief}`
          : extraction.factsInBrief;
      }

      // Merge urgency indicators
      if (extraction.isUrgent) {
        consolidated.isUrgent = true;
        if (extraction.urgencyIndicators) {
          consolidated.urgencyIndicators = this.mergeArrays(
            consolidated.urgencyIndicators || [],
            extraction.urgencyIndicators,
          );
        }
      }
    }

    // Update confidence based on number of supporting extractions
    consolidated.confidence = Math.min(
      0.95,
      (consolidated.confidence || 0.5) + (extractions.length - 1) * 0.1,
    );

    this.logger.log(
      `Consolidated ${extractions.length} extractions into master data`,
    );
    return consolidated;
  }

  /**
   * Convert database extraction to CaseExtractionResult
   */
  private extractionToResult(extraction: any): CaseExtractionResult {
    return {
      documentType: extraction.documentClassification,
      confidence: extraction.confidenceScore || 0.5,
      caseNumber: extraction.extractedCaseNumber,
      court: extraction.court,
      jurisdiction: extraction.jurisdiction,
      plaintiffs: extraction.plaintiffs || [],
      defendants: extraction.defendants || [],
      advocates: extraction.advocates || [],
      causeOfAction: extraction.causeOfAction,
      factsInBrief: extraction.factsInBrief,
      reliefSought: extraction.reliefSought || [],
      claimAmount: extraction.claimAmount
        ? Number(extraction.claimAmount)
        : undefined,
      legalIssues: extraction.legalIssues || [],
      applicableLaws: extraction.applicableLaws || [],
      precedentsCited: extraction.precedentsCited || [],
      isUrgent: extraction.isUrgent || false,
      urgencyIndicators: extraction.urgencyIndicators || [],
      urgencyReason: extraction.urgencyReason,
      extractionDate: extraction.extractedAt || new Date(),
      rawText: extraction.rawText || '',
    };
  }

  /**
   * Count amount of data in an extraction (for scoring)
   */
  private countExtractionData(extraction: any): number {
    let score = 0;
    if (extraction.plaintiffs?.length) score += extraction.plaintiffs.length;
    if (extraction.defendants?.length) score += extraction.defendants.length;
    if (extraction.advocates?.length) score += extraction.advocates.length;
    if (extraction.legalIssues?.length) score += extraction.legalIssues.length;
    if (extraction.applicableLaws?.length)
      score += extraction.applicableLaws.length;
    if (extraction.causeOfAction) score += 2;
    if (extraction.factsInBrief) score += 2;
    if (extraction.claimAmount) score += 1;
    return score;
  }

  /**
   * Merge party arrays avoiding duplicates
   */
  private mergeParties(existing: any[], newParties: any[]): any[] {
    const merged = [...existing];

    for (const newParty of newParties) {
      const isDuplicate = existing.some(
        (existingParty) =>
          existingParty.name?.toLowerCase() === newParty.name?.toLowerCase(),
      );

      if (!isDuplicate) {
        merged.push(newParty);
      }
    }

    return merged;
  }

  /**
   * Merge advocate arrays avoiding duplicates
   */
  private mergeAdvocates(existing: any[], newAdvocates: any[]): any[] {
    const merged = [...existing];

    for (const newAdvocate of newAdvocates) {
      const isDuplicate = existing.some(
        (existingAdvocate) =>
          existingAdvocate.name?.toLowerCase() ===
            newAdvocate.name?.toLowerCase() ||
          (existingAdvocate.lsn &&
            newAdvocate.lsn &&
            existingAdvocate.lsn === newAdvocate.lsn),
      );

      if (!isDuplicate) {
        merged.push(newAdvocate);
      }
    }

    return merged;
  }

  /**
   * Merge string arrays avoiding duplicates
   */
  private mergeArrays(existing: string[], newItems: string[]): string[] {
    const merged = [...existing];

    for (const item of newItems) {
      if (
        !existing.some(
          (existingItem) =>
            existingItem.toLowerCase().includes(item.toLowerCase()) ||
            item.toLowerCase().includes(existingItem.toLowerCase()),
        )
      ) {
        merged.push(item);
      }
    }

    return merged;
  }

  /**
   * Calculate confidence for a group based on member extractions
   */
  private calculateGroupConfidence(extractions: any[]): number {
    if (extractions.length === 0) return 0;

    const avgConfidence =
      extractions.reduce(
        (sum, extraction) => sum + (extraction.confidenceScore || 0.5),
        0,
      ) / extractions.length;

    // Bonus confidence for multiple supporting documents
    const groupBonus = Math.min(0.2, (extractions.length - 1) * 0.05);

    return Math.min(0.98, avgConfidence + groupBonus);
  }

  /**
   * Generate unique group ID
   */
  private generateGroupId(extractions: any[]): string {
    const ids = extractions
      .map((e) => e.id)
      .sort()
      .join('-');
    return `group-${ids.substring(0, 16)}`;
  }

  /**
   * Create case from consolidated extractions (bulk case creation)
   */
  async createCaseFromBulkExtractions(
    extractionIds: string[],
    createdById: string,
  ): Promise<BulkCaseCreationResult> {
    try {
      this.logger.log(
        `Starting bulk case creation from ${extractionIds.length} extractions`,
      );

      // Group related extractions
      const groups = await this.groupRelatedExtractions(extractionIds);

      if (groups.length === 0) {
        return {
          success: false,
          message: 'No valid extractions found for case creation',
          groupsProcessed: 0,
          extractionsProcessed: 0,
        };
      }

      // For now, create one case from the first (and likely only) group
      // In the future, we could handle multiple groups differently
      const primaryGroup = groups[0];

      if (groups.length > 1) {
        this.logger.warn(
          `Multiple groups detected (${groups.length}), using primary group with ${primaryGroup.extractions.length} extractions`,
        );
      }

      // Create case using consolidated data
      const caseId = await this.createCaseFromConsolidatedData(
        primaryGroup.consolidatedData,
        primaryGroup.extractions,
        createdById,
      );

      // Mark all extractions in the group as having created a case
      await this.prismaService.caseExtraction.updateMany({
        where: {
          id: { in: primaryGroup.extractions.map((e) => e.id) },
        },
        data: {
          caseCreated: true,
          caseId,
        },
      });

      // Link all source documents to the new case and add to vector store
      const documentIds = primaryGroup.extractions
        .map((e) => e.sourceDocument?.id)
        .filter(Boolean);

      if (documentIds.length > 0) {
        // Use DocumentsService to properly assign each document to case (includes vector store integration)
        for (const documentId of documentIds) {
          await this.documentsService.assignDocumentToCaseSystem(
            documentId,
            caseId,
          );
        }

        this.logger.log(
          `${documentIds.length} source documents linked to case ${caseId} and added to vector store`,
        );
      }

      // Get the created case
      const newCase = await this.prismaService.case.findUnique({
        where: { id: caseId },
        include: {
          judge: {
            select: {
              id: true,
              fullName: true,
              title: true,
            },
          },
          documents: {
            select: {
              id: true,
              originalName: true,
              documentType: true,
            },
          },
        },
      });

      return {
        success: true,
        message: `Successfully created case from ${primaryGroup.extractions.length} related documents`,
        caseId,
        case: newCase,
        groupsProcessed: 1,
        extractionsProcessed: primaryGroup.extractions.length,
      };
    } catch (error) {
      this.logger.error('Bulk case creation failed', error.stack);
      return {
        success: false,
        message: `Bulk case creation failed: ${error.message}`,
        groupsProcessed: 0,
        extractionsProcessed: 0,
        errors: [error.message],
      };
    }
  }

  /**
   * Create case from document IDs (works with pending/in-progress extractions)
   */
  async createCaseFromDocuments(
    documentIds: string[],
    createdById: string,
    options?: {
      priority?: string;
      notes?: string;
      assignToSelf?: boolean;
    },
  ): Promise<CaseFromDocumentsResult> {
    try {
      this.logger.log(
        `Creating case from ${documentIds.length} documents (including pending extractions)`,
      );

      // Fetch all documents
      const documents = await this.prismaService.document.findMany({
        where: {
          id: { in: documentIds },
        },
        include: {
          caseExtractions: {
            orderBy: { extractedAt: 'desc' },
            take: 1,
          },
        },
      });

      if (documents.length === 0) {
        return {
          success: false,
          message: 'No documents found with provided IDs',
          extractionsTotal: 0,
          extractionsCompleted: 0,
          extractionsPending: 0,
          extractionsFailed: 0,
        };
      }

      // Check if any documents are already linked to cases
      const alreadyLinked = documents.filter((doc) => doc.caseId);
      if (alreadyLinked.length === documents.length) {
        return {
          success: false,
          message:
            'All documents are already linked to existing cases. Cannot create a new case.',
          extractionsTotal: documents.length,
          extractionsCompleted: 0,
          extractionsPending: 0,
          extractionsFailed: 0,
        };
      }

      // Categorize extractions by status
      const extractionStats = {
        completed: [] as any[],
        pending: [] as any[],
        failed: [] as any[],
        none: [] as any[], // Documents with no extraction yet
      };

      documents.forEach((doc) => {
        if (doc.caseExtractions.length > 0) {
          const extraction = doc.caseExtractions[0];
          if (extraction.extractionStatus === 'COMPLETED') {
            extractionStats.completed.push(extraction);
          } else if (extraction.extractionStatus === 'FAILED') {
            extractionStats.failed.push(extraction);
          } else {
            extractionStats.pending.push(extraction);
          }
        } else {
          extractionStats.none.push(doc);
        }
      });

      // Use completed extractions to create the case
      // If no completed extractions, create with minimal data
      let caseData: Partial<CaseExtractionResult>;
      let sourceExtractionIds: string[] = [];

      if (extractionStats.completed.length > 0) {
        // Use the first completed extraction (or merge if multiple)
        const firstExtraction = extractionStats.completed[0];
        caseData = {
          documentType: firstExtraction.documentClassification || 'OTHER',
          confidence: firstExtraction.confidenceScore || 0.5,
          caseNumber: firstExtraction.extractedCaseNumber,
          court: firstExtraction.court,
          jurisdiction: firstExtraction.jurisdiction,
          plaintiffs: firstExtraction.plaintiffs || [],
          defendants: firstExtraction.defendants || [],
          advocates: firstExtraction.advocates || [],
          causeOfAction: firstExtraction.causeOfAction,
          factsInBrief: firstExtraction.factsInBrief,
          reliefSought: firstExtraction.reliefSought || [],
          claimAmount: firstExtraction.claimAmount
            ? parseFloat(firstExtraction.claimAmount.toString())
            : undefined,
          legalIssues: firstExtraction.legalIssues || [],
          applicableLaws: firstExtraction.applicableLaws || [],
          precedentsCited: firstExtraction.precedentsCited || [],
          isUrgent: firstExtraction.isUrgent || false,
          urgencyIndicators: firstExtraction.urgencyIndicators || [],
          urgencyReason: firstExtraction.urgencyReason,
          extractionDate: new Date(),
          rawText: firstExtraction.rawText || '',
        };
        sourceExtractionIds = extractionStats.completed.map((e) => e.id);
      } else {
        // Create minimal case data
        const firstDoc = documents[0];
        caseData = {
          documentType: 'OTHER' as any,
          confidence: 0.3,
          caseNumber: undefined, // Will be generated
          plaintiffs: [],
          defendants: [],
          advocates: [],
          isUrgent: false,
          extractionDate: new Date(),
          rawText: `Case created from ${documents.length} document(s). Extraction in progress.`,
        };
      }

      // Create the case
      const caseId = await this.createCaseFromConsolidatedData(
        caseData as CaseExtractionResult,
        extractionStats.completed,
        createdById,
      );

      // Link ALL documents to the case (regardless of extraction status)
      // Do this synchronously since it's fast
      for (const doc of documents) {
        if (!doc.caseId) {
          // Only update DB link - skip vector store operations (will be done in background)
          await this.prismaService.document.update({
            where: { id: doc.id },
            data: { caseId },
          });
          this.logger.log(`Linked document ${doc.id} to case ${caseId}`);
        }
      }

      // Update extraction status tracking in the case
      await this.prismaService.case.update({
        where: { id: caseId },
        data: {
          extractionsTotal: documents.length,
          extractionsCompleted: extractionStats.completed.length,
          extractionStatus:
            extractionStats.completed.length === documents.length
              ? 'COMPLETED'
              : extractionStats.pending.length + extractionStats.none.length > 0
                ? 'IN_PROGRESS'
                : 'PENDING',
          postCreationProcessingStatus: 'PENDING', // Will be updated by background job
        },
      });

      // Mark completed extractions as having created a case
      if (sourceExtractionIds.length > 0) {
        await this.prismaService.caseExtraction.updateMany({
          where: {
            id: { in: sourceExtractionIds },
          },
          data: {
            caseCreated: true,
            caseId,
          },
        });
      }

      // QUEUE BACKGROUND PROCESSING: Assistant creation, vector store, AI summary, legal research
      // This allows the user to get the case ID immediately while heavy operations run in background
      try {
        const createdCase = await this.prismaService.case.findUnique({
          where: { id: caseId },
          select: { isUrgent: true },
        });

        await this.casePostCreationQueue.queuePostCreationProcessing(
          caseId,
          documents.map(d => d.id),
          sourceExtractionIds,
          {
            priority: createdCase?.isUrgent ? 1 : 3, // Urgent cases get higher priority
            skipAssistant: false,
            skipVectorStore: false,
            skipAISummary: extractionStats.completed.length < 2, // Skip if less than 2 extractions
            skipLegalResearch: extractionStats.completed.length < documents.length, // Only if all extracted
          },
        );

        this.logger.log(
          `Queued post-creation processing for case ${caseId} (${documents.length} documents, ${extractionStats.completed.length} extracted)`,
        );
      } catch (queueError) {
        this.logger.error(
          `Failed to queue post-creation processing for case ${caseId}: ${queueError.message}`,
          queueError.stack,
        );
        // Mark processing as failed in the case
        await this.prismaService.case.update({
          where: { id: caseId },
          data: {
            postCreationProcessingStatus: 'FAILED',
            postCreationProcessingError: `Failed to queue: ${queueError.message}`,
          },
        });
        // Don't throw - case is created successfully, just background processing failed to queue
      }

      // Get the created case
      const newCase = await this.prismaService.case.findUnique({
        where: { id: caseId },
        include: {
          judge: {
            select: {
              id: true,
              fullName: true,
              title: true,
            },
          },
          documents: {
            select: {
              id: true,
              originalName: true,
              documentType: true,
              processingStatus: true,
            },
          },
        },
      });

      return {
        success: true,
        message: `Case created successfully with ${documents.length} documents. ${extractionStats.completed.length} extraction(s) completed, ${extractionStats.pending.length + extractionStats.none.length} pending.`,
        caseId,
        case: newCase,
        extractionsTotal: documents.length,
        extractionsCompleted: extractionStats.completed.length,
        extractionsPending:
          extractionStats.pending.length + extractionStats.none.length,
        extractionsFailed: extractionStats.failed.length,
      };
    } catch (error) {
      this.logger.error('Case creation from documents failed', error.stack);
      return {
        success: false,
        message: `Failed to create case from documents: ${error.message}`,
        extractionsTotal: documentIds.length,
        extractionsCompleted: 0,
        extractionsPending: 0,
        extractionsFailed: 0,
        errors: [error.message],
      };
    }
  }

  /**
   * Update existing case with new extraction data (called when document finishes extracting)
   */
  async updateCaseWithNewExtraction(
    caseId: string,
    extractionId: string,
  ): Promise<void> {
    try {
      this.logger.log(
        `Updating case ${caseId} with new extraction ${extractionId}`,
      );

      // Fetch the extraction
      const extraction = await this.prismaService.caseExtraction.findUnique({
        where: { id: extractionId },
      });

      if (!extraction || extraction.extractionStatus !== 'COMPLETED') {
        this.logger.warn(
          `Extraction ${extractionId} not found or not completed, skipping case update`,
        );
        return;
      }

      // Fetch the current case
      const currentCase = await this.prismaService.case.findUnique({
        where: { id: caseId },
      });

      if (!currentCase) {
        this.logger.warn(`Case ${caseId} not found, skipping update`);
        return;
      }

      // Parse current parties
      const currentParties = (currentCase.parties as any) || {
        plaintiffs: [],
        defendants: [],
      };

      // Merge plaintiffs (avoid duplicates by name)
      const newPlaintiffs = (extraction.plaintiffs as any[]) || [];
      const mergedPlaintiffs = [...currentParties.plaintiffs];

      newPlaintiffs.forEach((newPlaintiff) => {
        const exists = mergedPlaintiffs.some(
          (p: any) =>
            p.name?.toLowerCase() === newPlaintiff.name?.toLowerCase(),
        );
        if (!exists && newPlaintiff.name) {
          mergedPlaintiffs.push(newPlaintiff);
        }
      });

      // Merge defendants (avoid duplicates by name)
      const newDefendants = (extraction.defendants as any[]) || [];
      const mergedDefendants = [...currentParties.defendants];

      newDefendants.forEach((newDefendant) => {
        const exists = mergedDefendants.some(
          (d: any) =>
            d.name?.toLowerCase() === newDefendant.name?.toLowerCase(),
        );
        if (!exists && newDefendant.name) {
          mergedDefendants.push(newDefendant);
        }
      });

      // Merge legal issues (avoid duplicates)
      const currentLegalIssues = (currentCase.legalIssues as any[]) || [];
      const newLegalIssues = (extraction.legalIssues as any[]) || [];
      const mergedLegalIssues = [
        ...new Set([...currentLegalIssues, ...newLegalIssues]),
      ];

      // Update case number if current one is auto-generated and extraction has a real one
      let caseNumber = currentCase.caseNumber;
      if (
        extraction.extractedCaseNumber &&
        !extraction.extractedCaseNumber.includes('TEMP')
      ) {
        if (currentCase.caseNumber.includes('TEMP')) {
          caseNumber = extraction.extractedCaseNumber;
        }
      }

      // Prepare update data
      const updateData: any = {
        parties: {
          plaintiffs: mergedPlaintiffs,
          defendants: mergedDefendants,
        },
        legalIssues: mergedLegalIssues,
        updatedAt: new Date(),
      };

      // Update case number if changed
      if (caseNumber !== currentCase.caseNumber) {
        updateData.caseNumber = caseNumber;
      }

      // Update cause of action if not set
      if (!currentCase.description && extraction.causeOfAction) {
        updateData.description = extraction.causeOfAction;
      }

      // Update facts if not set
      if (!currentCase.facts && extraction.factsInBrief) {
        updateData.facts = extraction.factsInBrief;
      }

      // Update urgency if extraction indicates urgent and case is not
      if (extraction.isUrgent && !currentCase.isUrgent) {
        updateData.isUrgent = true;
      }

      // Increment extraction completed counter
      updateData.extractionsCompleted = currentCase.extractionsCompleted + 1;

      // Update extraction status if all done
      if (
        updateData.extractionsCompleted >= currentCase.extractionsTotal &&
        currentCase.extractionsTotal > 0
      ) {
        updateData.extractionStatus = 'COMPLETED';
      } else if (currentCase.extractionStatus === 'PENDING') {
        updateData.extractionStatus = 'IN_PROGRESS';
      }

      // REGENERATE AI SUMMARY: Use OpenAI to synthesize all extractions
      // Only regenerate if we have 2+ completed extractions (worth synthesizing)
      if (updateData.extractionsCompleted >= 2) {
        try {
          this.logger.log(
            `Regenerating AI-powered case summary for ${caseId} with ${updateData.extractionsCompleted} extractions`,
          );

          const aiSummary = await this.regenerateCaseSummaryFromExtractions(
            caseId,
          );

          // Update case with AI-generated comprehensive insights
          updateData.summary = aiSummary.summary;
          updateData.facts = aiSummary.facts;
          updateData.description = aiSummary.description;

          // Merge AI-identified key issues with existing ones (don't replace, augment)
          if (aiSummary.keyIssues?.length > 0) {
            updateData.legalIssues = Array.from(
              new Set([...mergedLegalIssues, ...aiSummary.keyIssues]),
            );
          }

          this.logger.log(
            `AI summary regeneration completed for case ${caseId}`,
          );
        } catch (summaryError) {
          this.logger.warn(
            `Failed to regenerate AI summary for case ${caseId}: ${summaryError.message}`,
          );
          // Don't fail the entire update - continue with basic merge
          // The case will still have the manually merged data
        }
      }

      // Update the case
      await this.prismaService.case.update({
        where: { id: caseId },
        data: updateData,
      });

      // Mark extraction as having updated the case
      await this.prismaService.caseExtraction.update({
        where: { id: extractionId },
        data: {
          caseCreated: true,
          caseId,
        },
      });

      this.logger.log(
        `Successfully updated case ${caseId} with extraction ${extractionId}. Extractions: ${updateData.extractionsCompleted}/${currentCase.extractionsTotal}`,
      );

      // TRIGGER LEGAL RESEARCH: Only when ALL extractions complete + AI summary regenerated
      if (updateData.extractionStatus === 'COMPLETED') {
        try {
          this.logger.log(
            `All extractions complete for case ${caseId}, triggering legal research`,
          );

          // Queue legal research job with priority based on urgency
          await this.kenyaLawResearchQueue.queueResearchJob(caseId, {
            priority: currentCase.isUrgent ? 1 : 3, // Urgent cases get highest priority
          });

          this.logger.log(
            `Successfully queued legal research for case ${caseId}`,
          );
        } catch (researchError) {
          this.logger.warn(
            `Failed to trigger legal research for case ${caseId}: ${researchError.message}`,
          );
          // Non-fatal error - case is still functional without legal research
        }
      }
    } catch (error) {
      this.logger.error(
        `Failed to update case ${caseId} with extraction ${extractionId}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Regenerate comprehensive case summary using AI based on ALL extractions
   * This method synthesizes insights from multiple document extractions using OpenAI
   */
  async regenerateCaseSummaryFromExtractions(caseId: string): Promise<{
    summary: string;
    facts: string;
    description: string;
    keyIssues: string[];
  }> {
    try {
      this.logger.log(
        `Regenerating AI-powered case summary for case ${caseId}`,
      );

      // 1. Fetch ALL completed extractions for this case with source documents
      const caseWithExtractions = await this.prismaService.case.findUnique({
        where: { id: caseId },
        include: {
          caseExtractions: {
            where: { extractionStatus: 'COMPLETED' },
            include: {
              sourceDocument: {
                select: {
                  originalName: true,
                  documentType: true,
                },
              },
            },
            orderBy: { extractedAt: 'asc' },
          },
        },
      });

      if (!caseWithExtractions || caseWithExtractions.caseExtractions.length === 0) {
        throw new Error(`No completed extractions found for case ${caseId}`);
      }

      const extractions = caseWithExtractions.caseExtractions;
      this.logger.log(
        `Found ${extractions.length} completed extractions to synthesize`,
      );

      // 2. Build extraction summaries for AI prompt
      const extractionSummaries = extractions
        .map((ext, idx) => {
          const doc = ext.sourceDocument;
          return `
### Document ${idx + 1}: ${doc?.originalName || 'Unknown Document'}
**Type**: ${doc?.documentType || 'Unknown'}
**Parties**: ${(ext.plaintiffs as any[])?.map((p: any) => p.name).join(', ') || 'N/A'} vs ${(ext.defendants as any[])?.map((d: any) => d.name).join(', ') || 'N/A'}
**Cause of Action**: ${ext.causeOfAction || 'Not specified'}
**Facts in Brief**: ${ext.factsInBrief || 'Not extracted'}
**Legal Issues**: ${(ext.legalIssues as any[])?.join('; ') || 'None identified'}
**Claim Amount**: ${ext.claimAmount ? `KES ${ext.claimAmount}` : 'Not specified'}
**Urgency**: ${ext.isUrgent ? 'Urgent' : 'Normal'}
`;
        })
        .join('\n---\n');

      // 3. Create comprehensive AI prompt
      const systemPrompt = `You are a senior legal analyst for the High Court of Kenya with expertise in Kenyan civil procedure, case law, and court documentation.

Your task is to analyze multiple legal documents from a single case and synthesize them into a comprehensive, professional case summary suitable for judicial records.

Guidelines:
- Identify and consolidate facts across all documents
- Recognize patterns, themes, and legal strategies
- Create a coherent narrative from fragmented information
- Use formal legal language appropriate for Kenyan courts
- Highlight key legal issues and applicable laws
- Note any inconsistencies or conflicts between documents
- Prioritize information from official court documents over supporting documents`;

      const userPrompt = `Analyze the following ${extractions.length} document(s) from Case ${caseWithExtractions.caseNumber}:

${extractionSummaries}

---

Based on ALL documents above, provide a comprehensive legal analysis in the following JSON format:

{
  "summary": "2-3 paragraph executive summary of the entire case, synthesizing information from all documents. Include: nature of dispute, key parties, primary legal issues, and current procedural status.",
  "facts": "Comprehensive chronological facts section combining all document facts. Present as a coherent narrative, not bullet points. Include dates, events, and relevant background.",
  "description": "Professional 1-paragraph case description suitable for court records. Should clearly state: parties, cause of action, and relief sought.",
  "keyIssues": ["Array of 3-7 key legal issues identified across all documents. Be specific to Kenyan law."]
}

Requirements:
- Synthesize, don't just concatenate
- Resolve conflicts by noting source document
- Use formal legal language
- Be comprehensive but concise
- Focus on legally relevant information`;

      // 4. Call OpenAI GPT-4o for synthesis
      const completion = await this.openai.chat.completions.create({
        model: 'gpt-4o',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        response_format: { type: 'json_object' },
        temperature: 0.3, // Lower temperature for more consistent legal analysis
        max_tokens: 3000,
      });

      // 5. Parse and validate response
      const content = completion.choices[0].message.content;
      if (!content) {
        throw new Error('Empty response from OpenAI');
      }

      const result = JSON.parse(content);

      // Validate required fields
      if (!result.summary || !result.facts || !result.description) {
        throw new Error('Invalid AI response: missing required fields');
      }

      this.logger.log(
        `Successfully regenerated case summary for ${caseId} from ${extractions.length} extractions`,
      );

      return {
        summary: result.summary,
        facts: result.facts,
        description: result.description,
        keyIssues: Array.isArray(result.keyIssues) ? result.keyIssues : [],
      };
    } catch (error) {
      this.logger.error(
        `Failed to regenerate case summary for ${caseId}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Create case from consolidated data
   */
  private async createCaseFromConsolidatedData(
    consolidatedData: CaseExtractionResult,
    sourceExtractions: any[],
    createdById: string,
  ): Promise<string> {
    // Generate or use case number
    let caseNumber = consolidatedData.caseNumber;

    if (!caseNumber) {
      caseNumber = await this.generateCaseNumber(
        consolidatedData.court || 'HCCC',
      );
    } else {
      // Check if case number already exists
      const existingCase = await this.prismaService.case.findUnique({
        where: { caseNumber },
      });

      if (existingCase) {
        this.logger.warn(
          `Case number ${caseNumber} already exists, generating new one`,
        );
        caseNumber = await this.generateCaseNumber(
          consolidatedData.court || 'HCCC',
        );
      }
    }

    // Create case with retry logic
    let newCase: any;
    let createAttempts = 0;
    const maxCreateAttempts = 3;

    while (createAttempts < maxCreateAttempts) {
      try {
        const filingDate = new Date();
        const rulingDeadline = new Date();
        rulingDeadline.setDate(filingDate.getDate() + 90);

        newCase = await this.prismaService.case.create({
          data: {
            caseNumber,
            title: this.generateCaseTitle(consolidatedData),
            type: this.determineCaseType(consolidatedData),
            status: 'DRAFT',
            priority: consolidatedData.isUrgent ? 'HIGH' : 'NORMAL',
            description: consolidatedData.factsInBrief,
            summary: consolidatedData.causeOfAction,
            facts: consolidatedData.factsInBrief,
            legalIssues: consolidatedData.legalIssues || [],
            parties: {
              plaintiffs: consolidatedData.plaintiffs || [],
              defendants: consolidatedData.defendants || [],
            },
            advocates: consolidatedData.advocates || [],
            claimAmount: consolidatedData.claimAmount,
            currency: 'KES',
            filingDate,
            rulingDeadline,
            isUrgent: consolidatedData.isUrgent,
            confidentialityLevel: 'PUBLIC',
            progressPercent: 0,
            createdBy: createdById,
          },
        });

        this.logger.log(
          `Bulk case created successfully: ${caseNumber} from ${sourceExtractions.length} documents`,
        );

        // Skip assistant creation - it will be handled by background job queue
        this.logger.log(
          `Bulk case ${newCase.id} created. Assistant and vector store setup will be handled by background processing.`,
        );

        break;
      } catch (error) {
        if (
          error.code === 'P2002' &&
          error.meta?.target?.includes('caseNumber')
        ) {
          createAttempts++;
          this.logger.warn(
            `Case number collision on bulk creation attempt ${createAttempts}, regenerating...`,
          );

          if (createAttempts >= maxCreateAttempts) {
            throw new Error(
              `Failed to create case after ${maxCreateAttempts} attempts due to case number collisions`,
            );
          }

          caseNumber = await this.generateCaseNumber(
            consolidatedData.court || 'HCCC',
          );
        } else {
          throw error;
        }
      }
    }

    return newCase.id;
  }

  /**
   * Suggest a category based on document type
   * Uses pattern matching to categorize free-form document types
   */
  private suggestDocumentCategory(documentType: string): string {
    if (!documentType) return 'Miscellaneous';

    // Normalize for comparison
    const normalizedType = documentType.toLowerCase();

    // Pattern-based categorization matching Kenyan legal document types
    if (
      normalizedType.includes('plaint') ||
      normalizedType.includes('defence') ||
      normalizedType.includes('reply')
    ) {
      return 'Pleadings';
    }
    if (
      normalizedType.includes('affidavit') ||
      normalizedType.includes('witness') ||
      normalizedType.includes('expert report') ||
      normalizedType.includes('documentary evidence')
    ) {
      return 'Evidence';
    }
    if (
      normalizedType.includes('application') ||
      normalizedType.includes('motion') ||
      normalizedType.includes('objection') ||
      normalizedType.includes('urgency')
    ) {
      return 'Applications';
    }
    if (
      normalizedType.includes('ruling') ||
      normalizedType.includes('judgment')
    ) {
      return 'Court Decisions';
    }
    if (
      normalizedType.includes('decree') ||
      normalizedType.includes('order') ||
      normalizedType.includes('directive')
    ) {
      return 'Court Orders';
    }
    if (
      normalizedType.includes('bill of costs') ||
      normalizedType.includes('taxation')
    ) {
      return 'Costs';
    }
    if (
      normalizedType.includes('summons') ||
      normalizedType.includes('notice')
    ) {
      return 'Notices';
    }

    // Default category for unmatched types
    return 'Miscellaneous';
  }
}
