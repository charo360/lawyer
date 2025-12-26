import { Injectable, Logger } from '@nestjs/common';
import { IntelligentDocumentAnalyzerService } from './intelligent-document-analyzer.service';
import {
  DocumentGenerationService,
  IntelligentGenerationRequest,
} from './document-generation.service';
import { CaseChatService } from '../../case-chat/case-chat.service';

export interface SmartRoutingRequest {
  caseId: string;
  userId: string;
  userMessage: string;
  context?: {
    requestType?: 'DOCUMENT_GENERATION' | 'LEGAL_INQUIRY' | 'GENERAL';
    urgency?: 'LOW' | 'NORMAL' | 'HIGH';
    sessionId?: string;
  };
}

export interface SmartRoutingResult {
  success: boolean;
  routedTo: 'DOCUMENT_GENERATION' | 'CASE_CHAT' | 'REQUIRES_CLARIFICATION';
  routingReason: string;
  confidence: number;

  // Document generation result (if routed to generation)
  documentResult?: {
    action: 'DOCUMENT_GENERATED' | 'REDIRECTED_TO_CHAT' | 'AWAITING_INPUTS';
    documentId?: string;
    missingInputs?: string[];
  };

  // Chat result (if routed to chat)
  chatResult?: {
    sessionId: string;
    messageId: string;
    response: string;
    sources: any[];
  };

  // Clarification needed
  clarificationQuestions?: string[];

  aiRecommendation: string;
  nextSteps: string[];
}

@Injectable()
export class SmartRoutingService {
  private readonly logger = new Logger(SmartRoutingService.name);

  constructor(
    private readonly intelligentAnalyzer: IntelligentDocumentAnalyzerService,
    private readonly documentGeneration: DocumentGenerationService,
    private readonly caseChat: CaseChatService,
  ) {}

  /**
   * Intelligently route user requests to appropriate service
   */
  async routeRequest(
    request: SmartRoutingRequest,
  ): Promise<SmartRoutingResult> {
    this.logger.log(
      `Smart routing request for case ${request.caseId}: "${request.userMessage}"`,
    );

    try {
      // Step 1: Analyze case context and user intent
      const routingDecision = await this.analyzeRoutingDecision(request);

      // Step 2: Route to appropriate service based on analysis
      switch (routingDecision.routeTo) {
        case 'DOCUMENT_GENERATION':
          return await this.handleDocumentGenerationRouting(
            request,
            routingDecision,
          );

        case 'CASE_CHAT':
          return await this.handleChatRouting(request, routingDecision);

        case 'REQUIRES_CLARIFICATION':
          return await this.handleClarificationRouting(
            request,
            routingDecision,
          );

        default:
          // Fallback to chat for safety
          return await this.handleChatRouting(request, {
            ...routingDecision,
            routeTo: 'CASE_CHAT',
            reason: 'Uncertain routing - defaulting to chat for safety',
          });
      }
    } catch (error) {
      this.logger.error(`Smart routing failed: ${error.message}`);

      // Fallback to chat on error
      return await this.handleChatRouting(request, {
        routeTo: 'CASE_CHAT',
        reason: `Routing error occurred - defaulting to chat: ${error.message}`,
        confidence: 0.1,
        clarificationQuestions: [],
      });
    }
  }

  /**
   * Handle Civil Stage 5 special routing (redirect to chat during trials)
   */
  async handleCivilStage5Routing(
    caseId: string,
    userId: string,
    userMessage: string,
    sessionId?: string,
  ): Promise<SmartRoutingResult> {
    this.logger.log(`Handling Civil Stage 5 routing for case ${caseId}`);

    try {
      // Directly route to chat with appropriate context
      const chatResult = await this.caseChat.processMessage(
        userMessage,
        caseId,
        userId,
        sessionId,
      );

      return {
        success: true,
        routedTo: 'CASE_CHAT',
        routingReason:
          'Civil Stage 5 (Trial/Hearing) - Using chat for legal inquiries during proceedings',
        confidence: 0.95,
        chatResult: {
          sessionId: chatResult.sessionId,
          messageId: chatResult.messageId,
          response: chatResult.response,
          sources: chatResult.sources,
        },
        aiRecommendation:
          'Using interactive chat for real-time legal assistance during trial proceedings',
        nextSteps: [
          'Continue using chat for legal research and procedural questions',
          'Generate formal documents only after trial proceedings are complete',
        ],
      };
    } catch (error) {
      this.logger.error(`Civil Stage 5 routing failed: ${error.message}`);
      throw error;
    }
  }

  /**
   * Get routing suggestions without executing
   */
  async getRoutingSuggestions(
    caseId: string,
    userMessage: string,
  ): Promise<{
    suggestedRoute:
      | 'DOCUMENT_GENERATION'
      | 'CASE_CHAT'
      | 'REQUIRES_CLARIFICATION';
    confidence: number;
    reasoning: string;
    alternatives: Array<{
      route: string;
      reason: string;
      confidence: number;
    }>;
  }> {
    const analysis = await this.analyzeRoutingDecision({
      caseId,
      userId: '',
      userMessage,
    });

    return {
      suggestedRoute: analysis.routeTo,
      confidence: analysis.confidence,
      reasoning: analysis.reason,
      alternatives: [
        {
          route: 'CASE_CHAT',
          reason: 'Interactive legal research and consultation',
          confidence: 0.8,
        },
        {
          route: 'DOCUMENT_GENERATION',
          reason: 'Generate formal court documents',
          confidence:
            analysis.routeTo === 'DOCUMENT_GENERATION'
              ? analysis.confidence
              : 0.3,
        },
      ],
    };
  }

  // Private helper methods

  private async analyzeRoutingDecision(request: SmartRoutingRequest): Promise<{
    routeTo: 'DOCUMENT_GENERATION' | 'CASE_CHAT' | 'REQUIRES_CLARIFICATION';
    reason: string;
    confidence: number;
    clarificationQuestions: string[];
  }> {
    // Get case analysis from intelligent analyzer
    const caseAnalysis = await this.intelligentAnalyzer.analyzeCaseRequirements(
      request.caseId,
    );

    // Determine action type based on user message
    const actionType = await this.intelligentAnalyzer.determineActionType(
      request.caseId,
      request.userMessage,
    );

    // Analyze message content for routing clues
    const messageAnalysis = this.analyzeMessageContent(request.userMessage);

    // Check for Civil Stage 5 (Evidence/Trial stage)
    if (caseAnalysis.currentStage === 'EVIDENCE') {
      return {
        routeTo: 'CASE_CHAT',
        reason:
          'Civil Stage 5 (Trial/Hearing) - Interactive chat recommended for legal inquiries',
        confidence: 0.9,
        clarificationQuestions: [],
      };
    }

    // Route based on action type and message analysis
    if (
      actionType === 'GENERATE_DOCUMENT' &&
      messageAnalysis.isDocumentRequest
    ) {
      return {
        routeTo: 'DOCUMENT_GENERATION',
        reason:
          'Clear document generation request with sufficient case context',
        confidence: Math.min(0.9, caseAnalysis.stageConfidence + 0.1),
        clarificationQuestions: [],
      };
    }

    if (actionType === 'USE_CHAT' || messageAnalysis.isInquiry) {
      return {
        routeTo: 'CASE_CHAT',
        reason:
          'Legal inquiry or research request - chat provides better interactive assistance',
        confidence: 0.85,
        clarificationQuestions: [],
      };
    }

    if (messageAnalysis.isAmbiguous) {
      return {
        routeTo: 'REQUIRES_CLARIFICATION',
        reason:
          'Request is ambiguous - clarification needed to determine appropriate service',
        confidence: 0.7,
        clarificationQuestions: this.generateClarificationQuestions(
          request.userMessage,
          caseAnalysis,
        ),
      };
    }

    // Default to chat for uncertain cases
    return {
      routeTo: 'CASE_CHAT',
      reason: 'Uncertain intent - defaulting to interactive chat for safety',
      confidence: 0.6,
      clarificationQuestions: [],
    };
  }

  private analyzeMessageContent(message: string): {
    isDocumentRequest: boolean;
    isInquiry: boolean;
    isAmbiguous: boolean;
    keywords: string[];
  } {
    const lowerMessage = message.toLowerCase();

    // Document generation keywords
    const documentKeywords = [
      'generate',
      'create',
      'draft',
      'prepare',
      'write',
      'judgment',
      'ruling',
      'order',
      'decree',
      'notice',
      'document',
      'formal',
      'official',
    ];

    // Inquiry keywords
    const inquiryKeywords = [
      'what',
      'how',
      'why',
      'when',
      'where',
      'who',
      'explain',
      'research',
      'find',
      'search',
      'precedent',
      'law',
      'statute',
      'case law',
      'legal',
      'procedure',
    ];

    // Ambiguous indicators
    const ambiguousKeywords = [
      'help',
      'assist',
      'need',
      'want',
      'can you',
      'please',
    ];

    const foundDocumentKeywords = documentKeywords.filter((keyword) =>
      lowerMessage.includes(keyword),
    );
    const foundInquiryKeywords = inquiryKeywords.filter((keyword) =>
      lowerMessage.includes(keyword),
    );
    const foundAmbiguousKeywords = ambiguousKeywords.filter((keyword) =>
      lowerMessage.includes(keyword),
    );

    return {
      isDocumentRequest: foundDocumentKeywords.length > 0,
      isInquiry: foundInquiryKeywords.length > 0,
      isAmbiguous:
        foundAmbiguousKeywords.length > 0 &&
        foundDocumentKeywords.length === 0 &&
        foundInquiryKeywords.length === 0,
      keywords: [
        ...foundDocumentKeywords,
        ...foundInquiryKeywords,
        ...foundAmbiguousKeywords,
      ],
    };
  }

  private generateClarificationQuestions(
    userMessage: string,
    caseAnalysis: any,
  ): string[] {
    const questions: string[] = [];

    // If message is too vague
    if (userMessage.length < 10) {
      questions.push(
        'Could you please provide more details about what you need?',
      );
    }

    // If multiple document types are possible
    if (caseAnalysis.documentRequirements.length > 1) {
      questions.push(
        'What type of document would you like to generate? (e.g., judgment, ruling, order)',
      );
    }

    // If missing critical inputs
    if (
      caseAnalysis.missingCriticalInputs &&
      caseAnalysis.missingCriticalInputs.length > 0
    ) {
      questions.push(
        `This case appears to be missing: ${(caseAnalysis.missingCriticalInputs || []).join(', ')}. Would you like to address these first?`,
      );
    }

    // If unclear between research and generation
    questions.push(
      'Are you looking to: (1) Generate a formal document, or (2) Research legal information and precedents?',
    );

    return questions.slice(0, 3); // Limit to 3 questions
  }

  private async handleDocumentGenerationRouting(
    request: SmartRoutingRequest,
    decision: any,
  ): Promise<SmartRoutingResult> {
    try {
      const generationRequest: IntelligentGenerationRequest = {
        caseId: request.caseId,
        userIntent: request.userMessage,
        customInstructions: '',
        urgency: request.context?.urgency || 'NORMAL',
      };

      const result = await this.documentGeneration.generateIntelligentDocument(
        generationRequest,
        request.userId,
      );

      return {
        success: result.success,
        routedTo: 'DOCUMENT_GENERATION',
        routingReason: decision.reason,
        confidence: decision.confidence,
        documentResult: {
          action: result.action,
          documentId: result.documentId,
        },
        aiRecommendation: result.aiRecommendation,
        nextSteps: this.getDocumentGenerationNextSteps(result),
      };
    } catch (error) {
      this.logger.error(`Document generation routing failed: ${error.message}`);

      // Fallback to chat
      return await this.handleChatRouting(request, {
        ...decision,
        routeTo: 'CASE_CHAT',
        reason: `Document generation failed: ${error.message}. Routing to chat for assistance.`,
      });
    }
  }

  private async handleChatRouting(
    request: SmartRoutingRequest,
    decision: any,
  ): Promise<SmartRoutingResult> {
    try {
      const chatResult = await this.caseChat.processMessage(
        request.userMessage,
        request.caseId,
        request.userId,
        request.context?.sessionId,
      );

      return {
        success: true,
        routedTo: 'CASE_CHAT',
        routingReason: decision.reason,
        confidence: decision.confidence,
        chatResult: {
          sessionId: chatResult.sessionId,
          messageId: chatResult.messageId,
          response: chatResult.response,
          sources: chatResult.sources,
        },
        aiRecommendation:
          'Using interactive chat for personalized legal assistance',
        nextSteps: ['Continue the conversation for more detailed assistance'],
      };
    } catch (error) {
      this.logger.error(`Chat routing failed: ${error.message}`);
      throw error;
    }
  }

  private async handleClarificationRouting(
    _request: SmartRoutingRequest,
    decision: any,
  ): Promise<SmartRoutingResult> {
    return {
      success: true,
      routedTo: 'REQUIRES_CLARIFICATION',
      routingReason: decision.reason,
      confidence: decision.confidence,
      clarificationQuestions: decision.clarificationQuestions,
      aiRecommendation:
        'Please provide clarification to ensure you receive the most appropriate assistance',
      nextSteps: [
        'Answer the clarification questions',
        'Provide more specific details about your request',
        'Specify whether you need document generation or legal consultation',
      ],
    };
  }

  private getDocumentGenerationNextSteps(result: any): string[] {
    const steps: string[] = [];

    switch (result.action) {
      case 'DOCUMENT_GENERATED':
        steps.push('Review the generated document for accuracy');
        steps.push('Make any necessary edits or revisions');
        steps.push('Submit for approval if required');
        break;

      case 'AWAITING_INPUTS':
        steps.push('Provide the missing information or documents');
        steps.push('Retry document generation once inputs are available');
        break;

      case 'REDIRECTED_TO_CHAT':
        steps.push('Use case chat for interactive assistance');
        steps.push('Gather required information through chat');
        steps.push('Return to document generation when ready');
        break;
    }

    return steps;
  }
}
